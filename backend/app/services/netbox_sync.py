import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import (
    Cable,
    Device,
    DeviceRole,
    DeviceType,
    Interface,
    IpAddress,
    Location,
    Manufacturer,
    Rack,
    Site,
    SyncLog,
    Vlan,
)
from app.services.netbox_client import NetBoxClient, NetBoxClientError

logger = logging.getLogger(__name__)

# In-process lock preventing overlapping manual syncs
_sync_lock = asyncio.Lock()


def is_sync_running() -> bool:
    return _sync_lock.locked()


def _val(obj: Any, default: str = "") -> str:
    """Extract NetBox choice field value (dict with 'value'/'label' or raw string)."""
    if isinstance(obj, dict):
        return str(obj.get("value") or obj.get("label") or default)
    if obj is None:
        return default
    return str(obj)


def _label(obj: Any, default: str = "") -> str:
    if isinstance(obj, dict):
        return str(obj.get("label") or obj.get("value") or default)
    if obj is None:
        return default
    return str(obj)


def _nested_id(obj: Any) -> int | None:
    if isinstance(obj, dict) and obj.get("id") is not None:
        return int(obj["id"])
    return None


def _nested_str(obj: Any, key: str = "name", default: str = "") -> str:
    if isinstance(obj, dict) and obj.get(key) is not None:
        return str(obj[key])
    return default


def _extract_mac(item: dict[str, Any]) -> str:
    # NetBox v4.2-4.7 exposes mac_address (string) and/or primary_mac_address (nested object)
    if item.get("mac_address"):
        return str(item["mac_address"])
    primary = item.get("primary_mac_address")
    if isinstance(primary, dict) and primary.get("mac_address"):
        return str(primary["mac_address"])
    return ""


def _parse_termination(terms: list[dict[str, Any]] | None) -> dict[str, Any]:
    if not terms:
        return {
            "object_type": "",
            "object_id": None,
            "device_id": None,
            "device_name": "",
            "termination_name": "",
        }
    first = terms[0]
    obj = first.get("object") or {}
    dev = obj.get("device") or {}
    return {
        "object_type": str(first.get("object_type") or ""),
        "object_id": first.get("object_id"),
        "device_id": _nested_id(dev),
        "device_name": _nested_str(dev, "name") or _nested_str(dev, "display"),
        "termination_name": str(obj.get("name") or obj.get("display") or ""),
    }


def _upsert_rows(db: Session, model: Any, rows: list[dict[str, Any]], chunk_size: int = 500) -> None:
    if not rows:
        return
    table = model.__table__
    pk_cols = [c.name for c in table.primary_key.columns]
    for i in range(0, len(rows), chunk_size):
        chunk = rows[i : i + chunk_size]
        stmt = pg_insert(table).values(chunk)
        update_cols = {
            col.name: getattr(stmt.excluded, col.name)
            for col in table.columns
            if col.name not in pk_cols
        }
        stmt = stmt.on_conflict_do_update(index_elements=pk_cols, set_=update_cols)
        db.execute(stmt)


def _prune_stale(db: Session, model: Any, valid_ids: set[int]) -> None:
    if not valid_ids:
        db.execute(delete(model))
    else:
        db.execute(delete(model).where(model.id.notin_(valid_ids)))


def get_cached_counts(db: Session) -> dict[str, int]:
    models = {
        "sites": Site,
        "locations": Location,
        "racks": Rack,
        "manufacturers": Manufacturer,
        "device_roles": DeviceRole,
        "device_types": DeviceType,
        "vlans": Vlan,
        "devices": Device,
        "interfaces": Interface,
        "ip_addresses": IpAddress,
        "cables": Cable,
    }
    return {
        name: int(db.scalar(select(func.count()).select_from(model)) or 0)
        for name, model in models.items()
    }


async def run_netbox_sync(db: Session, settings: Settings, trigger_type: str = "manual") -> SyncLog:
    """
    Pull all Phase 1 inventory objects from NetBox v4.7.5 (read-only) and upsert into PostgreSQL.
    If NetBox is unreachable or errors out, existing local data is left untouched and the
    failure is recorded in `sync_logs`.
    """
    if _sync_lock.locked():
        raise RuntimeError("A NetBox sync is already in progress.")

    async with _sync_lock:
        started_at = datetime.now(timezone.utc)
        perf_start = time.perf_counter()

        log = SyncLog(
            status="running",
            trigger_type=trigger_type,
            started_at=started_at,
            counts={},
            error_message="",
            netbox_url=settings.netbox_base_url,
        )
        db.add(log)
        db.commit()
        db.refresh(log)

        client = NetBoxClient(settings)
        try:
            # 1. Fetch all endpoints first before mutating local cache (atomic fallback guarantee)
            endpoints = {
                "sites": "/api/dcim/sites/",
                "locations": "/api/dcim/locations/",
                "racks": "/api/dcim/racks/",
                "manufacturers": "/api/dcim/manufacturers/",
                "device_roles": "/api/dcim/device-roles/",
                "device_types": "/api/dcim/device-types/",
                "vlans": "/api/ipam/vlans/",
                "devices": "/api/dcim/devices/",
                "interfaces": "/api/dcim/interfaces/",
                "ip_addresses": "/api/ipam/ip-addresses/",
                "cables": "/api/dcim/cables/",
            }
            raw: dict[str, list[dict[str, Any]]] = {}
            for key, ep in endpoints.items():
                raw[key] = await client.fetch_all(ep)

            now = datetime.now(timezone.utc)

            # 2. Transform records
            site_rows = [
                {
                    "id": item["id"],
                    "name": item.get("name") or f"Site-{item['id']}",
                    "slug": item.get("slug") or "",
                    "status": _val(item.get("status"), "active"),
                    "facility": item.get("facility") or "",
                    "physical_address": item.get("physical_address") or "",
                    "description": item.get("description") or "",
                    "netbox_url": item.get("display_url") or item.get("url") or "",
                    "synced_at": now,
                }
                for item in raw["sites"]
            ]

            location_rows = [
                {
                    "id": item["id"],
                    "name": item.get("name") or f"Location-{item['id']}",
                    "slug": item.get("slug") or "",
                    "site_id": _nested_id(item.get("site")),
                    "parent_id": _nested_id(item.get("parent")),
                    "status": _val(item.get("status"), "active"),
                    "description": item.get("description") or "",
                    "synced_at": now,
                }
                for item in raw["locations"]
            ]

            rack_rows = [
                {
                    "id": item["id"],
                    "name": item.get("name") or f"Rack-{item['id']}",
                    "site_id": _nested_id(item.get("site")),
                    "location_id": _nested_id(item.get("location")),
                    "status": _val(item.get("status"), "active"),
                    "u_height": item.get("u_height"),
                    "description": item.get("description") or "",
                    "synced_at": now,
                }
                for item in raw["racks"]
            ]

            manufacturer_rows = [
                {
                    "id": item["id"],
                    "name": item.get("name") or f"Manufacturer-{item['id']}",
                    "slug": item.get("slug") or "",
                    "description": item.get("description") or "",
                    "synced_at": now,
                }
                for item in raw["manufacturers"]
            ]

            role_rows = [
                {
                    "id": item["id"],
                    "name": item.get("name") or f"Role-{item['id']}",
                    "slug": item.get("slug") or "",
                    "color": item.get("color") or "64748b",
                    "description": item.get("description") or "",
                    "synced_at": now,
                }
                for item in raw["device_roles"]
            ]
            role_color_map = {r["id"]: r["color"] for r in role_rows}

            dtype_rows = [
                {
                    "id": item["id"],
                    "model": item.get("model") or f"Model-{item['id']}",
                    "slug": item.get("slug") or "",
                    "manufacturer_id": _nested_id(item.get("manufacturer")),
                    "manufacturer_name": _nested_str(item.get("manufacturer"), "name"),
                    "part_number": item.get("part_number") or "",
                    "u_height": int(item["u_height"]) if item.get("u_height") is not None else None,
                    "synced_at": now,
                }
                for item in raw["device_types"]
            ]

            vlan_rows = [
                {
                    "id": item["id"],
                    "vid": int(item.get("vid") or 0),
                    "name": item.get("name") or f"VLAN-{item.get('vid', item['id'])}",
                    "site_id": _nested_id(item.get("site")),
                    "site_name": _nested_str(item.get("site"), "name"),
                    "group_name": _nested_str(item.get("group"), "name"),
                    "status": _val(item.get("status"), "active"),
                    "role_name": _nested_str(item.get("role"), "name"),
                    "description": item.get("description") or "",
                    "synced_at": now,
                }
                for item in raw["vlans"]
            ]

            device_rows = []
            for item in raw["devices"]:
                dtype = item.get("device_type") or {}
                mfr = dtype.get("manufacturer") or {}
                role = item.get("role") or item.get("device_role") or {}
                role_id = _nested_id(role)
                pos = item.get("position")
                tags = [
                    t.get("name") or t.get("slug") or ""
                    for t in (item.get("tags") or [])
                    if isinstance(t, dict)
                ]
                device_rows.append(
                    {
                        "id": item["id"],
                        "name": item.get("name") or item.get("display") or f"Device-{item['id']}",
                        "status": _val(item.get("status"), "active"),
                        "site_id": _nested_id(item.get("site")),
                        "location_id": _nested_id(item.get("location")),
                        "rack_id": _nested_id(item.get("rack")),
                        "rack_position": f"U{int(pos)}" if pos is not None else "",
                        "role_id": role_id,
                        "device_type_id": _nested_id(dtype),
                        "manufacturer_name": _nested_str(mfr, "name"),
                        "device_type_model": str(dtype.get("model") or dtype.get("display") or ""),
                        "role_name": _nested_str(role, "name"),
                        "role_slug": _nested_str(role, "slug"),
                        "role_color": role_color_map.get(role_id or -1, "64748b"),
                        "site_name": _nested_str(item.get("site"), "name"),
                        "location_name": _nested_str(item.get("location"), "name"),
                        "rack_name": _nested_str(item.get("rack"), "name"),
                        "platform_name": _nested_str(item.get("platform"), "name"),
                        "serial": item.get("serial") or "",
                        "asset_tag": item.get("asset_tag") or "",
                        "primary_ip4": _nested_str(item.get("primary_ip4"), "address"),
                        "primary_ip6": _nested_str(item.get("primary_ip6"), "address"),
                        "description": item.get("description") or "",
                        "comments": item.get("comments") or "",
                        "tags": [t for t in tags if t],
                        "netbox_url": item.get("display_url") or item.get("url") or "",
                        "synced_at": now,
                    }
                )

            interface_device_map: dict[int, tuple[int, str, str]] = {}
            interface_rows = []
            for item in raw["interfaces"]:
                dev = item.get("device") or {}
                dev_id = _nested_id(dev)
                if dev_id is None:
                    continue
                dev_name = _nested_str(dev, "name") or _nested_str(dev, "display")
                iface_name = item.get("name") or f"if-{item['id']}"
                interface_device_map[item["id"]] = (dev_id, dev_name, iface_name)

                uvlan = item.get("untagged_vlan") or {}
                tvlans = [
                    {
                        "id": int(v["id"]),
                        "vid": int(v.get("vid") or 0),
                        "name": str(v.get("name") or f"VLAN {v.get('vid', '')}"),
                    }
                    for v in (item.get("tagged_vlans") or [])
                    if isinstance(v, dict) and v.get("id") is not None
                ]
                interface_rows.append(
                    {
                        "id": item["id"],
                        "device_id": dev_id,
                        "device_name": dev_name,
                        "name": iface_name,
                        "label": item.get("label") or "",
                        "type_value": _val(item.get("type")),
                        "type_label": _label(item.get("type")),
                        "enabled": bool(item.get("enabled", True)),
                        "mgmt_only": bool(item.get("mgmt_only", False)),
                        "speed": item.get("speed"),
                        "duplex": _val(item.get("duplex")),
                        "mtu": item.get("mtu"),
                        "mac_address": _extract_mac(item),
                        "description": item.get("description") or "",
                        "mode": _val(item.get("mode")),
                        "untagged_vlan_id": _nested_id(uvlan),
                        "untagged_vlan_vid": uvlan.get("vid") if isinstance(uvlan, dict) else None,
                        "untagged_vlan_name": _nested_str(uvlan, "name"),
                        "tagged_vlans": tvlans,
                        "cable_id": _nested_id(item.get("cable")),
                        "link_peers": item.get("link_peers") or [],
                        "synced_at": now,
                    }
                )

            ip_rows = []
            for item in raw["ip_addresses"]:
                assigned_type = str(item.get("assigned_object_type") or "")
                assigned_id = item.get("assigned_object_id")
                assigned_obj = item.get("assigned_object") or {}
                dev_id: int | None = None
                dev_name = ""
                iface_name = ""
                if assigned_type == "dcim.interface" and assigned_id in interface_device_map:
                    dev_id, dev_name, iface_name = interface_device_map[assigned_id]
                elif isinstance(assigned_obj, dict):
                    dev = assigned_obj.get("device") or {}
                    dev_id = _nested_id(dev)
                    dev_name = _nested_str(dev, "name")
                    iface_name = str(assigned_obj.get("name") or "")

                ip_rows.append(
                    {
                        "id": item["id"],
                        "address": item.get("address") or "",
                        "status": _val(item.get("status"), "active"),
                        "dns_name": item.get("dns_name") or "",
                        "description": item.get("description") or "",
                        "vrf_name": _nested_str(item.get("vrf"), "name"),
                        "assigned_object_type": assigned_type,
                        "assigned_object_id": assigned_id,
                        "device_id": dev_id,
                        "device_name": dev_name,
                        "interface_name": iface_name,
                        "synced_at": now,
                    }
                )

            cable_rows = []
            for item in raw["cables"]:
                a_info = _parse_termination(item.get("a_terminations"))
                b_info = _parse_termination(item.get("b_terminations"))
                length_val = item.get("length")
                length_unit = _val(item.get("length_unit"))
                length_str = f"{length_val} {length_unit}".strip() if length_val is not None else ""
                cable_rows.append(
                    {
                        "id": item["id"],
                        "label": item.get("label") or "",
                        "type": _val(item.get("type")),
                        "status": _val(item.get("status"), "connected"),
                        "color": item.get("color") or "",
                        "length": length_str,
                        "description": item.get("description") or "",
                        "a_object_type": a_info["object_type"],
                        "a_object_id": a_info["object_id"],
                        "a_device_id": a_info["device_id"],
                        "a_device_name": a_info["device_name"],
                        "a_termination_name": a_info["termination_name"],
                        "b_object_type": b_info["object_type"],
                        "b_object_id": b_info["object_id"],
                        "b_device_id": b_info["device_id"],
                        "b_device_name": b_info["device_name"],
                        "b_termination_name": b_info["termination_name"],
                        "a_terminations": item.get("a_terminations") or [],
                        "b_terminations": item.get("b_terminations") or [],
                        "synced_at": now,
                    }
                )

            # 3. Upsert and prune in a single DB transaction (DeviceNote & SyncLog preserved)
            sync_plan: list[tuple[str, Any, list[dict[str, Any]]]] = [
                ("sites", Site, site_rows),
                ("locations", Location, location_rows),
                ("racks", Rack, rack_rows),
                ("manufacturers", Manufacturer, manufacturer_rows),
                ("device_roles", DeviceRole, role_rows),
                ("device_types", DeviceType, dtype_rows),
                ("vlans", Vlan, vlan_rows),
                ("devices", Device, device_rows),
                ("interfaces", Interface, interface_rows),
                ("ip_addresses", IpAddress, ip_rows),
                ("cables", Cable, cable_rows),
            ]
            counts: dict[str, int] = {}
            for name, model, rows in sync_plan:
                _upsert_rows(db, model, rows)
                _prune_stale(db, model, {r["id"] for r in rows})
                counts[name] = len(rows)

            finished_at = datetime.now(timezone.utc)
            log.status = "success"
            log.finished_at = finished_at
            log.duration_ms = int((time.perf_counter() - perf_start) * 1000)
            log.counts = counts
            log.error_message = ""
            db.commit()
            db.refresh(log)
            logger.info("NetBox sync completed in %dms: %s", log.duration_ms, counts)
            return log

        except (NetBoxClientError, Exception) as exc:
            db.rollback()
            logger.exception("NetBox sync failed: %s", exc)
            # Re-fetch log in a clean transaction so failure is persisted while local inventory stays intact
            failed_log = db.get(SyncLog, log.id)
            if failed_log is not None:
                failed_log.status = "failed"
                failed_log.finished_at = datetime.now(timezone.utc)
                failed_log.duration_ms = int((time.perf_counter() - perf_start) * 1000)
                failed_log.error_message = str(exc)
                db.commit()
                db.refresh(failed_log)
                return failed_log
            raise
