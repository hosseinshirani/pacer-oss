import re
from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Cable, Device, DeviceNote, DeviceRole, Interface, IpAddress, Site
from app.schemas import (
    DeviceDetailOut,
    DeviceMetadataUpdate,
    DeviceSummaryOut,
    InterfaceOut,
    NeighborOut,
    VlanRef,
)
from app.services.path_trace import is_switch_device

router = APIRouter(prefix="/api/devices", tags=["devices"])


def _natural_port_key(name: str) -> list[tuple[int, int | str]]:
    """
    Natural sort key for network interface names so Gi1/0/2 sorts before Gi1/0/10,
    and ether2 sorts before ether10.
    """
    parts = re.split(r"(\d+)", name.lower())
    key: list[tuple[int, int | str]] = []
    for p in parts:
        if not p:
            continue
        if p.isdigit():
            key.append((0, int(p)))
        else:
            key.append((1, p))
    return key


@router.get("/filters")
def get_device_filters(db: Session = Depends(get_db)) -> dict:
    sites = db.scalars(select(Site).order_by(Site.name)).all()
    roles = db.scalars(select(DeviceRole).order_by(DeviceRole.name)).all()
    statuses = sorted(
        {
            s
            for s in db.scalars(select(Device.status).distinct()).all()
            if s
        }
    )
    return {
        "sites": [{"id": s.id, "name": s.name} for s in sites],
        "roles": [{"id": r.id, "name": r.name, "slug": r.slug, "color": r.color} for r in roles],
        "statuses": statuses,
    }


@router.get("", response_model=list[DeviceSummaryOut])
def list_devices(
    q: str = Query(default="", max_length=200),
    site_id: int | None = Query(default=None),
    role_id: int | None = Query(default=None),
    status: str | None = Query(default=None),
    switches_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[DeviceSummaryOut]:
    stmt = select(Device)
    if site_id is not None:
        stmt = stmt.where(Device.site_id == site_id)
    if role_id is not None:
        stmt = stmt.where(Device.role_id == role_id)
    if status:
        stmt = stmt.where(Device.status == status)
    if q.strip():
        pat = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                Device.name.ilike(pat),
                Device.primary_ip4.ilike(pat),
                Device.device_type_model.ilike(pat),
                Device.manufacturer_name.ilike(pat),
                Device.site_name.ilike(pat),
                Device.location_name.ilike(pat),
                Device.role_name.ilike(pat),
                Device.serial.ilike(pat),
            )
        )

    devices = db.scalars(stmt.order_by(Device.name)).all()

    # Pre-aggregate interface counts per device
    ifaces = db.scalars(select(Interface)).all()
    total_ifaces: dict[int, int] = defaultdict(int)
    connected_ifaces: dict[int, int] = defaultdict(int)
    for iface in ifaces:
        total_ifaces[iface.device_id] += 1
        if iface.cable_id is not None:
            connected_ifaces[iface.device_id] += 1

    out: list[DeviceSummaryOut] = []
    for d in devices:
        is_sw = is_switch_device(d, settings)
        if switches_only and not is_sw:
            continue
        out.append(
            DeviceSummaryOut(
                id=d.id,
                name=d.name,
                status=d.status,
                site_id=d.site_id,
                site_name=d.site_name,
                location_name=d.location_name,
                rack_name=d.rack_name,
                role_id=d.role_id,
                role_name=d.role_name,
                role_slug=d.role_slug,
                role_color=d.role_color,
                manufacturer_name=d.manufacturer_name,
                device_type_model=d.device_type_model,
                primary_ip4=d.primary_ip4,
                serial=d.serial,
                asset_tag=d.asset_tag,
                is_switch=is_sw,
                interface_count=total_ifaces[d.id],
                connected_interface_count=connected_ifaces[d.id],
            )
        )
    return out


@router.get("/resolve/{identifier}", response_model=DeviceDetailOut)
def resolve_device_qr(
    identifier: str,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DeviceDetailOut:
    """Resolve a QR code identifier (numeric ID, hostname, asset tag, serial, or primary IP)."""
    key = identifier.strip()
    device: Device | None = None
    if key.isdigit():
        device = db.get(Device, int(key))
    if device is None:
        device = db.scalar(select(Device).where(func.lower(Device.name) == key.lower()))
    if device is None:
        device = db.scalar(
            select(Device).where(
                or_(
                    func.lower(Device.asset_tag) == key.lower(),
                    func.lower(Device.serial) == key.lower(),
                    Device.primary_ip4 == key,
                    Device.primary_ip4.ilike(f"{key}/%"),
                )
            )
        )
    if device is None:
        raise HTTPException(status_code=404, detail=f"No device matching '{identifier}' found.")
    return get_device_detail(device_id=device.id, db=db, settings=settings)


@router.get("/{device_id}", response_model=DeviceDetailOut)
def get_device_detail(
    device_id: int,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> DeviceDetailOut:
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device {device_id} not found.")

    note = db.get(DeviceNote, device_id)
    ifaces = db.scalars(select(Interface).where(Interface.device_id == device_id)).all()
    ifaces.sort(key=lambda i: _natural_port_key(i.name))

    # Map IPs assigned to this device's interfaces
    ips = db.scalars(select(IpAddress).where(IpAddress.device_id == device_id)).all()
    ips_by_iface_id: dict[int, list[str]] = defaultdict(list)
    for ip in ips:
        if ip.assigned_object_id:
            ips_by_iface_id[ip.assigned_object_id].append(ip.address)

    # Load cables touching this device
    cables = db.scalars(
        select(Cable).where(
            or_(Cable.a_device_id == device_id, Cable.b_device_id == device_id)
        )
    ).all()
    cable_by_id = {c.id: c for c in cables}

    # Resolve neighbor device metadata
    neighbor_ids = {
        c.b_device_id if c.a_device_id == device_id else c.a_device_id
        for c in cables
    }
    neighbor_ids.discard(None)
    neighbor_devices = (
        {d.id: d for d in db.scalars(select(Device).where(Device.id.in_(neighbor_ids))).all()}
        if neighbor_ids
        else {}
    )

    vlan_map: dict[int, VlanRef] = {}
    neighbors: list[NeighborOut] = []
    iface_outs: list[InterfaceOut] = []
    connected_count = 0

    for iface in ifaces:
        uvlan = None
        if iface.untagged_vlan_id and iface.untagged_vlan_vid is not None:
            uvlan = VlanRef(
                id=iface.untagged_vlan_id,
                vid=iface.untagged_vlan_vid,
                name=iface.untagged_vlan_name or f"VLAN {iface.untagged_vlan_vid}",
            )
            vlan_map[uvlan.id] = uvlan

        tvlans: list[VlanRef] = []
        for tv in iface.tagged_vlans or []:
            if isinstance(tv, dict) and tv.get("id") is not None:
                ref = VlanRef(
                    id=int(tv["id"]),
                    vid=int(tv.get("vid") or 0),
                    name=str(tv.get("name") or f"VLAN {tv.get('vid', '')}"),
                )
                tvlans.append(ref)
                vlan_map[ref.id] = ref

        conn_dev_id: int | None = None
        conn_dev_name = ""
        conn_iface_name = ""
        cable_label = ""
        cable_status = ""
        cable_type = ""
        is_uplink = False

        if iface.cable_id and iface.cable_id in cable_by_id:
            connected_count += 1
            c = cable_by_id[iface.cable_id]
            cable_label = c.label
            cable_status = c.status
            cable_type = c.type
            if c.a_device_id == device_id and c.a_object_id == iface.id:
                conn_dev_id = c.b_device_id
                conn_dev_name = c.b_device_name
                conn_iface_name = c.b_termination_name
            elif c.b_device_id == device_id and c.b_object_id == iface.id:
                conn_dev_id = c.a_device_id
                conn_dev_name = c.a_device_name
                conn_iface_name = c.a_termination_name
            elif c.a_device_id == device_id:
                conn_dev_id = c.b_device_id
                conn_dev_name = c.b_device_name
                conn_iface_name = c.b_termination_name
            else:
                conn_dev_id = c.a_device_id
                conn_dev_name = c.a_device_name
                conn_iface_name = c.a_termination_name

            ndev = neighbor_devices.get(conn_dev_id) if conn_dev_id else None
            if ndev and is_switch_device(ndev, settings):
                is_uplink = True

            if conn_dev_name:
                neighbors.append(
                    NeighborOut(
                        device_id=conn_dev_id,
                        device_name=conn_dev_name,
                        device_role=ndev.role_name if ndev else "",
                        device_ip=ndev.primary_ip4 if ndev else "",
                        local_interface=iface.name,
                        remote_interface=conn_iface_name,
                        cable_id=c.id,
                        cable_label=c.label,
                        cable_status=c.status,
                    )
                )

        if not is_uplink:
            lower_desc = f"{iface.name} {iface.description} {iface.type_value}".lower()
            if (
                iface.mode in ("tagged", "tagged-all")
                or "sfp" in lower_desc
                or "uplink" in lower_desc
                or "trunk" in lower_desc
                or "ten" in lower_desc
            ):
                is_uplink = True

        iface_outs.append(
            InterfaceOut(
                id=iface.id,
                name=iface.name,
                label=iface.label,
                type_value=iface.type_value,
                type_label=iface.type_label,
                enabled=iface.enabled,
                mgmt_only=iface.mgmt_only,
                speed=iface.speed,
                duplex=iface.duplex,
                mtu=iface.mtu,
                mac_address=iface.mac_address,
                description=iface.description,
                mode=iface.mode,
                untagged_vlan=uvlan,
                tagged_vlans=tvlans,
                ip_addresses=ips_by_iface_id.get(iface.id, []),
                cable_id=iface.cable_id,
                cable_label=cable_label,
                cable_status=cable_status,
                cable_type=cable_type,
                connected_device_id=conn_dev_id,
                connected_device_name=conn_dev_name,
                connected_interface_name=conn_iface_name,
                is_uplink=is_uplink,
            )
        )

    sorted_vlans = sorted(vlan_map.values(), key=lambda v: v.vid)

    return DeviceDetailOut(
        id=device.id,
        name=device.name,
        status=device.status,
        site_id=device.site_id,
        site_name=device.site_name,
        location_name=device.location_name,
        rack_name=device.rack_name,
        rack_position=device.rack_position,
        role_id=device.role_id,
        role_name=device.role_name,
        role_slug=device.role_slug,
        role_color=device.role_color,
        manufacturer_name=device.manufacturer_name,
        device_type_model=device.device_type_model,
        platform_name=device.platform_name,
        primary_ip4=device.primary_ip4,
        primary_ip6=device.primary_ip6,
        serial=device.serial,
        asset_tag=device.asset_tag,
        description=device.description,
        comments=device.comments,
        tags=device.tags or [],
        netbox_url=device.netbox_url,
        is_switch=is_switch_device(device, settings),
        interface_count=len(iface_outs),
        connected_interface_count=connected_count,
        pacer_notes=note.notes if note else "",
        pacer_tags=note.custom_tags if note else [],
        vlans=sorted_vlans,
        neighbors=neighbors,
        interfaces=iface_outs,
    )


@router.put("/{device_id}/metadata")
def update_device_metadata(
    device_id: int,
    payload: DeviceMetadataUpdate,
    db: Session = Depends(get_db),
) -> dict:
    device = db.get(Device, device_id)
    if device is None:
        raise HTTPException(status_code=404, detail=f"Device {device_id} not found.")

    clean_tags = [t.strip() for t in payload.custom_tags if t.strip()]
    note = db.get(DeviceNote, device_id)
    if note is None:
        note = DeviceNote(
            device_id=device_id,
            notes=payload.notes,
            custom_tags=clean_tags,
            updated_at=datetime.now(timezone.utc),
        )
        db.add(note)
    else:
        note.notes = payload.notes
        note.custom_tags = clean_tags
        note.updated_at = datetime.now(timezone.utc)

    db.commit()
    return {
        "device_id": device_id,
        "notes": note.notes,
        "custom_tags": note.custom_tags,
        "updated_at": note.updated_at,
    }
