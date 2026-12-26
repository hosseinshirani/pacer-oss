from fastapi import APIRouter, Depends, Query
from sqlalchemy import cast, or_, select, String
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Cable, Device, DeviceRole, Interface, IpAddress, Location, Site, Vlan
from app.schemas import SearchHit, SearchResponse

router = APIRouter(prefix="/api/search", tags=["search"])


@router.get("", response_model=SearchResponse)
def global_search(
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=60, ge=1, le=200),
    db: Session = Depends(get_db),
) -> SearchResponse:
    term = q.strip()
    if not term:
        return SearchResponse(query="", total=0, results=[])

    pattern = f"%{term}%"
    hits: list[SearchHit] = []
    per_cat = max(10, limit // 4)

    # 1. Devices
    devices = db.scalars(
        select(Device)
        .where(
            or_(
                Device.name.ilike(pattern),
                Device.primary_ip4.ilike(pattern),
                Device.serial.ilike(pattern),
                Device.asset_tag.ilike(pattern),
                Device.device_type_model.ilike(pattern),
                Device.manufacturer_name.ilike(pattern),
                Device.site_name.ilike(pattern),
                Device.location_name.ilike(pattern),
                Device.role_name.ilike(pattern),
                Device.description.ilike(pattern),
            )
        )
        .order_by(Device.name)
        .limit(per_cat)
    ).all()
    for d in devices:
        hits.append(
            SearchHit(
                category="device",
                id=d.id,
                title=d.name,
                subtitle=" · ".join(
                    p for p in [d.device_type_model, d.primary_ip4, d.site_name, d.location_name] if p
                ),
                badge=d.role_name or "Device",
                status=d.status,
                device_id=d.id,
                meta={"serial": d.serial, "ip": d.primary_ip4, "site": d.site_name},
            )
        )

    # 2. IP Addresses
    ips = db.scalars(
        select(IpAddress)
        .where(
            or_(
                IpAddress.address.ilike(pattern),
                IpAddress.dns_name.ilike(pattern),
                IpAddress.description.ilike(pattern),
                IpAddress.device_name.ilike(pattern),
            )
        )
        .order_by(IpAddress.address)
        .limit(per_cat)
    ).all()
    for ip in ips:
        sub_parts = [p for p in [ip.device_name, ip.interface_name, ip.dns_name, ip.description] if p]
        hits.append(
            SearchHit(
                category="ip_address",
                id=ip.id,
                title=ip.address,
                subtitle=" · ".join(sub_parts) or "Unassigned IP",
                badge="IP Address",
                status=ip.status,
                device_id=ip.device_id,
                meta={"dns_name": ip.dns_name, "interface": ip.interface_name},
            )
        )

    # 3. Interfaces & MAC Addresses
    interfaces = db.scalars(
        select(Interface)
        .where(
            or_(
                Interface.name.ilike(pattern),
                Interface.mac_address.ilike(pattern),
                Interface.description.ilike(pattern),
                Interface.label.ilike(pattern),
                Interface.device_name.ilike(pattern),
            )
        )
        .order_by(Interface.device_name, Interface.name)
        .limit(per_cat)
    ).all()
    for iface in interfaces:
        sub_parts = [
            p
            for p in [
                iface.device_name,
                iface.mac_address,
                f"VLAN {iface.untagged_vlan_vid}" if iface.untagged_vlan_vid else "",
                iface.description,
            ]
            if p
        ]
        hits.append(
            SearchHit(
                category="interface",
                id=iface.id,
                title=f"{iface.device_name} : {iface.name}",
                subtitle=" · ".join(sub_parts),
                badge=iface.type_label or "Interface",
                status="active" if iface.enabled else "offline",
                device_id=iface.device_id,
                meta={"mac": iface.mac_address, "interface": iface.name},
            )
        )

    # 4. VLANs
    vlans = db.scalars(
        select(Vlan)
        .where(
            or_(
                Vlan.name.ilike(pattern),
                cast(Vlan.vid, String).ilike(pattern),
                Vlan.description.ilike(pattern),
                Vlan.site_name.ilike(pattern),
            )
        )
        .order_by(Vlan.vid)
        .limit(15)
    ).all()
    for v in vlans:
        hits.append(
            SearchHit(
                category="vlan",
                id=v.id,
                title=f"VLAN {v.vid} — {v.name}",
                subtitle=" · ".join(p for p in [v.site_name, v.group_name, v.description] if p),
                badge="VLAN",
                status=v.status,
                device_id=None,
                meta={"vid": v.vid, "site": v.site_name},
            )
        )

    # 5. Sites
    sites = db.scalars(
        select(Site)
        .where(or_(Site.name.ilike(pattern), Site.slug.ilike(pattern), Site.description.ilike(pattern)))
        .order_by(Site.name)
        .limit(10)
    ).all()
    for s in sites:
        hits.append(
            SearchHit(
                category="site",
                id=s.id,
                title=s.name,
                subtitle=s.physical_address or s.description or s.slug,
                badge="Site",
                status=s.status,
                device_id=None,
                meta={"site_id": s.id},
            )
        )

    # 6. Locations
    locations = db.scalars(
        select(Location)
        .where(or_(Location.name.ilike(pattern), Location.description.ilike(pattern)))
        .order_by(Location.name)
        .limit(10)
    ).all()
    for loc in locations:
        hits.append(
            SearchHit(
                category="location",
                id=loc.id,
                title=loc.name,
                subtitle=loc.description or loc.slug,
                badge="Location",
                status=loc.status,
                device_id=None,
                meta={"site_id": loc.site_id},
            )
        )

    # 7. Device Roles
    roles = db.scalars(
        select(DeviceRole)
        .where(or_(DeviceRole.name.ilike(pattern), DeviceRole.slug.ilike(pattern)))
        .order_by(DeviceRole.name)
        .limit(10)
    ).all()
    for role in roles:
        hits.append(
            SearchHit(
                category="role",
                id=role.id,
                title=role.name,
                subtitle=role.description or role.slug,
                badge="Role",
                status="active",
                device_id=None,
                meta={"role_id": role.id, "color": role.color},
            )
        )

    # 8. Cables (by cable label or endpoints)
    cables = db.scalars(
        select(Cable)
        .where(
            or_(
                Cable.label.ilike(pattern),
                Cable.a_device_name.ilike(pattern),
                Cable.b_device_name.ilike(pattern),
                Cable.description.ilike(pattern),
            )
        )
        .order_by(Cable.id)
        .limit(12)
    ).all()
    for c in cables:
        title = c.label or f"Cable #{c.id}"
        hits.append(
            SearchHit(
                category="cable",
                id=c.id,
                title=title,
                subtitle=f"{c.a_device_name}:{c.a_termination_name} ↔ {c.b_device_name}:{c.b_termination_name}",
                badge="Cable",
                status=c.status,
                device_id=c.a_device_id or c.b_device_id,
                meta={"cable_id": c.id, "label": c.label},
            )
        )

    trimmed = hits[:limit]
    return SearchResponse(query=term, total=len(trimmed), results=trimmed)
