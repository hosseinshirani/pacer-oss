from collections import defaultdict
import re
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
import httpx
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Cable, Device, Interface
from app.routers.labels import build_normalized_cables, compute_device_suggestions
from app.services.netbox_sync import is_sync_running, run_netbox_sync
from app.services.path_trace import is_switch_device
from app.services.standards import STANDARD_HOSTNAME_RE, is_100m_phone_model

router = APIRouter(prefix="/api/audit", tags=["audit"])


class CablePushItem(BaseModel):
    cable_id: int
    label: str
    color: str | None = None


class DevicePushItem(BaseModel):
    device_id: int
    name: str | None = None
    description: str | None = None
    asset_tag: str | None = None
    status: str | None = None


class InterfacePushItem(BaseModel):
    interface_id: int
    name: str | None = None
    description: str | None = None


class NetBoxPushRequest(BaseModel):
    write_token: str = ""
    cable_updates: list[CablePushItem] = Field(default_factory=list)
    device_updates: list[DevicePushItem] = Field(default_factory=list)
    interface_updates: list[InterfacePushItem] = Field(default_factory=list)
    auto_resync: bool = True


@router.get("/report")
def get_hygiene_and_1g_report(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    devices = db.scalars(select(Device).order_by(Device.name)).all()
    interfaces = db.scalars(select(Interface)).all()
    cables = db.scalars(select(Cable)).all()

    dev_map = {d.id: d for d in devices}
    ifaces_by_dev: dict[int, list[Interface]] = defaultdict(list)
    vnic_ids: set[int] = set()
    for inf in interfaces:
        ifaces_by_dev[inf.device_id].append(inf)
        if inf.name == "vNIC0":
            vnic_ids.add(inf.device_id)

    # Adjacency map for daisy-chain & 1G bottleneck inspection
    adj: dict[int, list[tuple[str, int, str, int]]] = defaultdict(list)
    cable_cnt_by_dev: dict[int, int] = defaultdict(int)
    for c in cables:
        if c.a_device_id:
            cable_cnt_by_dev[c.a_device_id] += 1
        if c.b_device_id:
            cable_cnt_by_dev[c.b_device_id] += 1
        if c.a_device_id and c.b_device_id and c.a_device_id != c.b_device_id:
            adj[c.a_device_id].append((c.a_termination_name, c.b_device_id, c.b_termination_name, c.id))
            adj[c.b_device_id].append((c.b_termination_name, c.a_device_id, c.a_termination_name, c.id))

    # 1. Detect 1G PC Bottlenecks & IPP Daisy-Chains (Switch -> IPP -> PC, Switch -> IPP -> IPP, 100M Switch Ports)
    bottlenecks_1g: list[dict] = []
    seen_chains: set[tuple[int, int]] = set()

    for d in devices:
        r_low = (d.role_name or "").lower()
        if r_low == "workstation":
            for local_p, peer_id, peer_p, cid in adj.get(d.id, []):
                peer = dev_map.get(peer_id)
                if not peer:
                    continue
                peer_role = (peer.role_name or "").lower()
                if peer_role == "ipp":
                    # Find upstream switch of that IPP (or second IPP if Switch -> IPP1 -> IPP2 -> PC!)
                    sw_dev = None
                    sw_port = ""
                    extra_hop = ""
                    for p2_lp, p2_id, p2_rp, _ in adj.get(peer.id, []):
                        if p2_id == d.id:
                            continue
                        cand = dev_map.get(p2_id)
                        if not cand:
                            continue
                        if is_switch_device(cand, settings):
                            sw_dev = cand
                            sw_port = p2_rp
                            break
                        if (cand.role_name or "").lower() == "ipp":
                            extra_hop = f" → {cand.name} ({cand.device_type_model})"
                            for p3_lp, p3_id, p3_rp, _ in adj.get(cand.id, []):
                                cand3 = dev_map.get(p3_id)
                                if cand3 and is_switch_device(cand3, settings):
                                    sw_dev = cand3
                                    sw_port = p3_rp
                                    break

                    throttled = is_100m_phone_model(peer.device_type_model)
                    seen_chains.add((d.id, peer.id))
                    bottlenecks_1g.append(
                        {
                            "endpoint_id": d.id,
                            "endpoint_name": d.name,
                            "endpoint_role": d.role_name,
                            "location_name": d.location_name or peer.location_name,
                            "site_name": d.site_name,
                            "chain_type": f"Switch{extra_hop} → IPP → PC",
                            "via_device_id": peer.id,
                            "via_device_name": peer.name,
                            "via_device_model": peer.device_type_model,
                            "switch_id": sw_dev.id if sw_dev else None,
                            "switch_name": sw_dev.name if sw_dev else "Undocumented",
                            "switch_port": sw_port,
                            "max_speed_mbps": 100 if throttled else 1000,
                            "blocks_1g": throttled,
                            "remediation": (
                                f"Run direct CAT6 patch for {d.name} OR replace {peer.device_type_model} with Dual-Gigabit IPP"
                                if throttled
                                else "Gigabit passthrough OK"
                            ),
                        }
                    )
                elif is_switch_device(peer, settings):
                    # Check if switch port speed is 100M
                    sw_if = next((i for i in ifaces_by_dev.get(peer.id, []) if i.name == peer_p), None)
                    if sw_if and sw_if.speed and 0 < sw_if.speed <= 100_000:
                        bottlenecks_1g.append(
                            {
                                "endpoint_id": d.id,
                                "endpoint_name": d.name,
                                "endpoint_role": d.role_name,
                                "location_name": d.location_name,
                                "site_name": d.site_name,
                                "chain_type": "Direct Switch Port @ 100M",
                                "via_device_id": None,
                                "via_device_name": "Direct",
                                "via_device_model": "",
                                "switch_id": peer.id,
                                "switch_name": peer.name,
                                "switch_port": peer_p,
                                "max_speed_mbps": sw_if.speed // 1000,
                                "blocks_1g": True,
                                "remediation": f"Inspect 2-pair cable/keystone or speed config on {peer.name}:{peer_p}",
                            }
                        )

        elif r_low == "ipp":
            # Also report Switch -> IPP -> IPP daisy-chains
            for local_p, peer_id, peer_p, _ in adj.get(d.id, []):
                peer = dev_map.get(peer_id)
                if peer and (peer.role_name or "").lower() == "ipp" and d.id < peer.id:
                    bottlenecks_1g.append(
                        {
                            "endpoint_id": peer.id,
                            "endpoint_name": peer.name,
                            "endpoint_role": "IPP",
                            "location_name": peer.location_name or d.location_name,
                            "site_name": peer.site_name,
                            "chain_type": "Switch → IPP → IPP",
                            "via_device_id": d.id,
                            "via_device_name": d.name,
                            "via_device_model": d.device_type_model,
                            "switch_id": None,
                            "switch_name": "Chained Phone",
                            "switch_port": f"{d.name}:{local_p}",
                            "max_speed_mbps": 100 if is_100m_phone_model(d.device_type_model) else 1000,
                            "blocks_1g": False,
                            "remediation": "Phone-to-phone chain (single failure drops both phones)",
                        }
                    )

    # 2. Device Naming & Taxonomy Hygiene
    suggestions = compute_device_suggestions(devices, vnic_ids)
    device_hygiene: list[dict] = []
    compliant_devices = 0

    for d in devices:
        is_vm = d.id in vnic_ids or "VM" in (d.tags or [])
        passive_roles = {"cable manager", "power module", "patch panel"}
        flags: list[str] = []

        if re.search(r"\s", d.name):
            flags.append("HAS_SPACE")
        if re.match(r"^(?:NODE-|DESKTOP-|WIN-|VM-|IPP-[0-9A-F]{6})", d.name, re.IGNORECASE):
            flags.append("AUTO_MAC_NAME")
        if any(c.islower() for c in d.name) and any(c.isupper() for c in d.name):
            flags.append("MIXED_CASE")
        if not STANDARD_HOSTNAME_RE.match(d.name):
            flags.append("NON_STD_NAME")
        if not (d.location_name or "").strip():
            flags.append("NO_LOCATION")
        if not (d.primary_ip4 or "").strip() and (d.role_name or "").lower() not in (passive_roles | {"access switch"}):
            flags.append("NO_IP")
        if cable_cnt_by_dev[d.id] == 0 and not is_vm and (d.role_name or "").lower() not in passive_roles:
            flags.append("UNCABLED")

        if not flags:
            compliant_devices += 1
        else:
            device_hygiene.append(
                {
                    "device_id": d.id,
                    "current_name": d.name,
                    "suggested_name": suggestions.get(d.id, d.name),
                    "role_name": d.role_name,
                    "site_name": d.site_name,
                    "location_name": d.location_name,
                    "primary_ip4": d.primary_ip4,
                    "model": d.device_type_model,
                    "is_vm": is_vm,
                    "flags": flags,
                }
            )

    # 3. Cable Labeling Hygiene
    norm_cables = build_normalized_cables(cables, dev_map, settings)
    cable_hygiene = [c for c in norm_cables if not c["is_standard"]]
    labeled_cable_count = sum(1 for c in norm_cables if c["is_labeled"])

    # 4. Interface Naming Hygiene
    interface_hygiene: list[dict] = []
    for inf in interfaces:
        if " " in inf.name:
            interface_hygiene.append(
                {
                    "interface_id": inf.id,
                    "device_id": inf.device_id,
                    "device_name": inf.device_name,
                    "current_name": inf.name,
                    "suggested_name": inf.name.split()[0],
                    "suggested_description": inf.description or inf.name,
                    "reason": "Whitespace in interface name",
                }
            )

    pc_1g_blocked = sum(1 for b in bottlenecks_1g if b["endpoint_role"] == "WorkStation" and b["blocks_1g"])

    return {
        "summary": {
            "total_devices": len(devices),
            "compliant_devices": compliant_devices,
            "devices_with_gaps": len(device_hygiene),
            "total_cables": len(norm_cables),
            "labeled_cables": labeled_cable_count,
            "unlabeled_cables": len(norm_cables) - labeled_cable_count,
            "pc_1g_bottlenecks": pc_1g_blocked,
            "daisy_chains_total": len(bottlenecks_1g),
            "interface_gaps": len(interface_hygiene),
        },
        "bottlenecks_1g": bottlenecks_1g,
        "device_hygiene": device_hygiene,
        "cable_hygiene": cable_hygiene,
        "interface_hygiene": interface_hygiene,
    }


@router.post("/push-netbox")
async def push_approved_to_netbox(
    req: NetBoxPushRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    """
    Human-approved, non-destructive PATCH write-back to NetBox v4.7 REST API.
    Never deletes any object; optionally triggers an immediate Pacer re-sync.
    """
    if not settings.netbox_base_url:
        raise HTTPException(status_code=400, detail="NETBOX_URL is not configured.")

    auth_header = settings.build_netbox_auth_header(req.write_token)
    if not auth_header:
        raise HTTPException(status_code=400, detail="Provide a NetBox write API token.")

    total_ops = len(req.cable_updates) + len(req.device_updates) + len(req.interface_updates)
    if total_ops == 0:
        raise HTTPException(status_code=400, detail="No approved updates submitted.")

    headers = {
        "Authorization": auth_header,
        "Accept": "application/json",
        "Content-Type": "application/json",
    }

    applied = 0
    failed = 0
    errors: list[dict[str, Any]] = []

    async with httpx.AsyncClient(
        base_url=settings.netbox_base_url,
        headers=headers,
        verify=settings.netbox_verify_ssl,
        timeout=httpx.Timeout(settings.netbox_timeout_seconds),
    ) as client:
        for cu in req.cable_updates:
            payload: dict[str, Any] = {"label": cu.label.strip()}
            if cu.color:
                payload["color"] = cu.color.lstrip("#").lower()
            r = await client.patch(f"/api/dcim/cables/{cu.cable_id}/", json=payload)
            if r.is_success:
                applied += 1
            else:
                failed += 1
                errors.append({"type": "cable", "id": cu.cable_id, "status": r.status_code, "error": r.text[:240]})

        for du in req.device_updates:
            payload = {k: v for k, v in du.model_dump(exclude={"device_id"}).items() if v is not None}
            if not payload:
                continue
            r = await client.patch(f"/api/dcim/devices/{du.device_id}/", json=payload)
            if r.is_success:
                applied += 1
            else:
                failed += 1
                errors.append({"type": "device", "id": du.device_id, "status": r.status_code, "error": r.text[:240]})

        for iu in req.interface_updates:
            payload = {k: v for k, v in iu.model_dump(exclude={"interface_id"}).items() if v is not None}
            if not payload:
                continue
            r = await client.patch(f"/api/dcim/interfaces/{iu.interface_id}/", json=payload)
            if r.is_success:
                applied += 1
            else:
                failed += 1
                errors.append({"type": "interface", "id": iu.interface_id, "status": r.status_code, "error": r.text[:240]})

    synced = False
    if req.auto_resync and applied > 0 and not is_sync_running():
        log = await run_netbox_sync(db=db, settings=settings, trigger_type="writeback")
        synced = log.status == "success"

    return {
        "applied": applied,
        "failed": failed,
        "errors": errors,
        "auto_resynced": synced,
    }
