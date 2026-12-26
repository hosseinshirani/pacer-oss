from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Cable, Device

router = APIRouter(prefix="/api/topology", tags=["topology"])


@router.get("")
def get_topology(
    site: str | None = Query(default=None),
    role: str | None = Query(default=None),
    connected_only: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> dict:
    dev_q = db.query(Device)
    if site:
        dev_q = dev_q.filter(Device.site_name == site)
    if role:
        dev_q = dev_q.filter(Device.role_name == role)
    devices = dev_q.all()
    dev_map = {d.id: d for d in devices}

    cables = db.query(Cable).all()
    edges = []
    connected_ids: set[int] = set()

    for c in cables:
        if c.a_device_id in dev_map and c.b_device_id in dev_map and c.a_device_id != c.b_device_id:
            connected_ids.add(c.a_device_id)
            connected_ids.add(c.b_device_id)
            edges.append({
                "id": f"c-{c.id}",
                "source": str(c.a_device_id),
                "target": str(c.b_device_id),
                "source_port": c.a_termination_name,
                "target_port": c.b_termination_name,
                "label": f"{c.a_termination_name} ↔ {c.b_termination_name}",
                "cable_type": c.type,
                "cable_color": c.color,
            })

    nodes = []
    for d in devices:
        if connected_only and d.id not in connected_ids:
            continue
        nodes.append({
            "id": str(d.id),
            "device_id": d.id,
            "name": d.name,
            "status": d.status,
            "role": d.role_name,
            "role_slug": d.role_slug,
            "role_color": d.role_color,
            "site": d.site_name,
            "location": d.location_name,
            "rack": d.rack_name,
            "primary_ip4": d.primary_ip4,
            "model": f"{d.manufacturer_name} {d.device_type_model}".strip(),
        })

    all_sites = sorted({d.site_name for d in db.query(Device.site_name).distinct() if d.site_name})
    all_roles = sorted({d.role_name for d in db.query(Device.role_name).distinct() if d.role_name})

    return {
        "nodes": nodes,
        "edges": edges,
        "filters": {"sites": all_sites, "roles": all_roles},
    }
