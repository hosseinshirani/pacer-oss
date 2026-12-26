import base64
from collections import defaultdict
from datetime import datetime, timezone
import math
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Cable, Device, FloorPlan, FloorPlanPin, FloorPlanZone, Location, Site
from app.services.standards import classify_cable, location_to_area_code

router = APIRouter(prefix="/api/floorplans", tags=["floorplans"])
CAD_ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets" / "floorplans"


def _load_cad_asset_uri(filename: str) -> str:
    if not filename:
        return ""
    fp = CAD_ASSETS_DIR / filename
    if not fp.is_file():
        return ""
    mime = "image/png" if fp.suffix.lower() == ".png" else "image/jpeg"
    b64 = base64.b64encode(fp.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{b64}"


class FloorPlanCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    site_id: int | None = None
    building: str = ""
    floor_label: str = ""
    image_data: str = ""
    description: str = ""


class FloorPlanUpdate(BaseModel):
    name: str | None = None
    site_id: int | None = None
    building: str | None = None
    floor_label: str | None = None
    image_data: str | None = None
    description: str | None = None


class ZoneUpsert(BaseModel):
    location_id: int | None = None
    label: str = Field(..., min_length=1, max_length=150)
    area_code: str = ""
    x_pct: float = Field(default=5.0, ge=-5.0, le=105.0)
    y_pct: float = Field(default=5.0, ge=-5.0, le=105.0)
    w_pct: float = Field(default=18.0, ge=0.0, le=200.0)
    h_pct: float = Field(default=18.0, ge=0.0, le=200.0)
    color: str = "#06b6d4"

    def clamped(self) -> tuple[float, float, float, float]:
        """Clamp the rectangle so it always stays fully inside the 0-100% canvas (min 2% size)."""
        x = min(98.0, max(0.0, self.x_pct))
        y = min(98.0, max(0.0, self.y_pct))
        w = min(100.0 - x, max(2.0, self.w_pct))
        h = min(100.0 - y, max(2.0, self.h_pct))
        return round(x, 2), round(y, 2), round(w, 2), round(h, 2)


class PinUpsert(BaseModel):
    device_id: int
    x_pct: float = Field(..., ge=0.0, le=100.0)
    y_pct: float = Field(..., ge=0.0, le=100.0)


# Generic starter campus blueprint for quick demo & onboarding
STARTER_PLANS = [
    {
        "name": "HQ — Floor 1 (Server Room, Offices & Warehouse)",
        "site_match": "hq",
        "building": "Main Campus Building",
        "floor_label": "Floor 1",
        "cad_image": "",
        "description": "Starter demo campus blueprint with Server Room, Engineering, Finance, Lobby, Warehouse, and Security zones. Upload your own CAD/PNG blueprint image and customize zones to match your NetBox locations.",
        "zones": [
            ("Server Room", "SRV", 6.0, 8.0, 22.0, 32.0, "#06b6d4"),
            ("Engineering", "ENG", 30.0, 8.0, 32.0, 32.0, "#3b82f6"),
            ("Finance", "FIN", 64.0, 8.0, 30.0, 32.0, "#14b8a6"),
            ("Lobby", "LBY", 6.0, 44.0, 28.0, 46.0, "#8b5cf6"),
            ("Warehouse", "WH", 36.0, 44.0, 42.0, 46.0, "#f59e0b"),
            ("Security", "SEC", 80.0, 44.0, 14.0, 46.0, "#ef4444"),
        ],
    },
]


@router.get("")
def list_floorplans(db: Session = Depends(get_db)) -> dict:
    plans = db.scalars(select(FloorPlan).order_by(FloorPlan.name)).all()
    zone_counts = dict(
        db.execute(
            select(FloorPlanZone.floorplan_id, func.count(FloorPlanZone.id)).group_by(
                FloorPlanZone.floorplan_id
            )
        ).all()
    )
    pin_counts = dict(
        db.execute(
            select(FloorPlanPin.floorplan_id, func.count(FloorPlanPin.id)).group_by(
                FloorPlanPin.floorplan_id
            )
        ).all()
    )
    sites = db.scalars(select(Site).order_by(Site.name)).all()
    site_name_by_id = {s.id: s.name for s in sites}
    locations = db.scalars(select(Location).order_by(Location.name)).all()

    return {
        "floorplans": [
            {
                "id": p.id,
                "name": p.name,
                "site_id": p.site_id,
                "site_name": p.site_name,
                "building": p.building,
                "floor_label": p.floor_label,
                "has_image": bool(p.image_data),
                "description": p.description,
                "zone_count": int(zone_counts.get(p.id, 0)),
                "pin_count": int(pin_counts.get(p.id, 0)),
                "updated_at": p.updated_at,
            }
            for p in plans
        ],
        "sites": [{"id": s.id, "name": s.name} for s in sites],
        "locations": [
            {
                "id": loc.id,
                "name": loc.name,
                "site_id": loc.site_id,
                "site_name": site_name_by_id.get(loc.site_id or -1, ""),
                "area_code": location_to_area_code(loc.name),
            }
            for loc in locations
        ],
    }


@router.post("/seed-starter")
def seed_starter_floorplans(
    sync_cad: bool = False,
    db: Session = Depends(get_db),
) -> dict:
    """
    Create a generic starter campus blueprint with common NetBox location zones (Server Room, Offices, Warehouse).
    When sync_cad=True, refreshes zones on matching starter blueprints without deleting custom user floor plans or pins.
    """
    existing_by_name = {p.name: p for p in db.scalars(select(FloorPlan)).all()}
    sites = db.scalars(select(Site)).all()
    locations = db.scalars(select(Location)).all()

    def find_site(match_key: str) -> Site | None:
        for s in sites:
            low = s.name.lower().replace(" ", "")
            if match_key in low:
                return s
        return sites[0] if sites else None

    def find_location(z_label: str, site: Site | None) -> Location | None:
        matches = [
            loc
            for loc in locations
            if loc.name.lower() == z_label.lower()
            and (site is None or loc.site_id == site.id)
        ]
        return matches[0] if matches else None

    created = 0
    updated = 0
    for spec in STARTER_PLANS:
        site = find_site(spec["site_match"])
        cad_uri = _load_cad_asset_uri(spec.get("cad_image", ""))
        existing = existing_by_name.get(spec["name"])

        if existing is not None:
            if not sync_cad:
                continue
            if cad_uri:
                existing.image_data = cad_uri
            existing.description = spec["description"]
            existing.updated_at = datetime.now(timezone.utc)
            db.execute(delete(FloorPlanZone).where(FloorPlanZone.floorplan_id == existing.id))
            target_fp = existing
            updated += 1
        else:
            target_fp = FloorPlan(
                name=spec["name"],
                site_id=site.id if site else None,
                site_name=site.name if site else "",
                building=spec["building"],
                floor_label=spec["floor_label"],
                image_data=cad_uri,
                description=spec["description"],
            )
            db.add(target_fp)
            db.flush()
            created += 1

        for z_label, area_code, x, y, w, h, color in spec["zones"]:
            loc_match = find_location(z_label, site)
            db.add(
                FloorPlanZone(
                    floorplan_id=target_fp.id,
                    location_id=loc_match.id if loc_match else None,
                    label=z_label,
                    area_code=area_code,
                    x_pct=float(x),
                    y_pct=float(y),
                    w_pct=float(w),
                    h_pct=float(h),
                    color=color,
                )
            )

    db.commit()
    return {"created": created, "updated": updated}


@router.post("")
def create_floorplan(payload: FloorPlanCreate, db: Session = Depends(get_db)) -> dict:
    site = db.get(Site, payload.site_id) if payload.site_id else None
    fp = FloorPlan(
        name=payload.name.strip(),
        site_id=site.id if site else None,
        site_name=site.name if site else "",
        building=payload.building.strip(),
        floor_label=payload.floor_label.strip(),
        image_data=payload.image_data or "",
        description=payload.description.strip(),
    )
    db.add(fp)
    db.commit()
    db.refresh(fp)
    return {"id": fp.id, "name": fp.name}


@router.get("/{fp_id}")
def get_floorplan_detail(fp_id: int, db: Session = Depends(get_db)) -> dict:
    fp = db.get(FloorPlan, fp_id)
    if fp is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")

    zones = db.scalars(
        select(FloorPlanZone).where(FloorPlanZone.floorplan_id == fp_id).order_by(FloorPlanZone.id)
    ).all()
    pins = db.scalars(select(FloorPlanPin).where(FloorPlanPin.floorplan_id == fp_id)).all()

    pinned_ids = {p.device_id for p in pins}
    all_devices = {d.id: d for d in db.scalars(select(Device)).all()}
    cables = db.scalars(select(Cable)).all()

    # Build live cable edges between devices pinned on this floorplan + external uplink summary
    edges = []
    external_links: dict[int, list[dict]] = defaultdict(list)

    for c in cables:
        a_id, b_id = c.a_device_id, c.b_device_id
        if not a_id or not b_id or a_id == b_id:
            continue
        da, db_dev = all_devices.get(a_id), all_devices.get(b_id)
        _, cable_class, color_hex = classify_cable(
            da.role_name if da else "",
            db_dev.role_name if db_dev else "",
            da.site_name if da else "",
            db_dev.site_name if db_dev else "",
        )
        if a_id in pinned_ids and b_id in pinned_ids:
            edges.append(
                {
                    "cable_id": c.id,
                    "label": c.label or f"#{c.id}",
                    "cable_class": cable_class,
                    "color": f"#{color_hex}",
                    "from_device_id": a_id,
                    "from_port": c.a_termination_name,
                    "to_device_id": b_id,
                    "to_port": c.b_termination_name,
                }
            )
        elif a_id in pinned_ids and db_dev:
            external_links[a_id].append(
                {
                    "peer_id": b_id,
                    "peer_name": db_dev.name,
                    "peer_role": db_dev.role_name,
                    "local_port": c.a_termination_name,
                    "remote_port": c.b_termination_name,
                    "cable_label": c.label,
                }
            )
        elif b_id in pinned_ids and da:
            external_links[b_id].append(
                {
                    "peer_id": a_id,
                    "peer_name": da.name,
                    "peer_role": da.role_name,
                    "local_port": c.b_termination_name,
                    "remote_port": c.a_termination_name,
                    "cable_label": c.label,
                }
            )

    pin_out = []
    for p in pins:
        d = all_devices.get(p.device_id)
        if not d:
            continue
        pin_out.append(
            {
                "id": p.id,
                "device_id": d.id,
                "name": d.name,
                "role_name": d.role_name,
                "role_slug": d.role_slug,
                "role_color": d.role_color or "64748b",
                "status": d.status,
                "primary_ip4": (d.primary_ip4 or "").split("/")[0],
                "site_name": d.site_name,
                "location_name": d.location_name,
                "rack_name": d.rack_name,
                "model": d.device_type_model,
                "x_pct": p.x_pct,
                "y_pct": p.y_pct,
                "external_links": external_links.get(d.id, [])[:4],
            }
        )

    return {
        "id": fp.id,
        "name": fp.name,
        "site_id": fp.site_id,
        "site_name": fp.site_name,
        "building": fp.building,
        "floor_label": fp.floor_label,
        "image_data": fp.image_data,
        "description": fp.description,
        "zones": [
            {
                "id": z.id,
                "location_id": z.location_id,
                "label": z.label,
                "area_code": z.area_code,
                "x_pct": z.x_pct,
                "y_pct": z.y_pct,
                "w_pct": z.w_pct,
                "h_pct": z.h_pct,
                "color": z.color,
            }
            for z in zones
        ],
        "pins": pin_out,
        "edges": edges,
    }


@router.put("/{fp_id}")
def update_floorplan(fp_id: int, payload: FloorPlanUpdate, db: Session = Depends(get_db)) -> dict:
    fp = db.get(FloorPlan, fp_id)
    if fp is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")
    if payload.name is not None:
        fp.name = payload.name.strip() or fp.name
    if payload.site_id is not None:
        site = db.get(Site, payload.site_id)
        fp.site_id = site.id if site else None
        fp.site_name = site.name if site else ""
    if payload.building is not None:
        fp.building = payload.building.strip()
    if payload.floor_label is not None:
        fp.floor_label = payload.floor_label.strip()
    if payload.image_data is not None:
        fp.image_data = payload.image_data
    if payload.description is not None:
        fp.description = payload.description.strip()
    fp.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": fp.id, "name": fp.name, "has_image": bool(fp.image_data)}


@router.delete("/{fp_id}")
def delete_floorplan(fp_id: int, db: Session = Depends(get_db)) -> dict:
    fp = db.get(FloorPlan, fp_id)
    if fp is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")
    db.execute(delete(FloorPlanZone).where(FloorPlanZone.floorplan_id == fp_id))
    db.execute(delete(FloorPlanPin).where(FloorPlanPin.floorplan_id == fp_id))
    db.delete(fp)
    db.commit()
    return {"deleted": fp_id}


@router.post("/{fp_id}/zones")
def create_zone(fp_id: int, payload: ZoneUpsert, db: Session = Depends(get_db)) -> dict:
    if db.get(FloorPlan, fp_id) is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")
    x, y, w, h = payload.clamped()
    z = FloorPlanZone(
        floorplan_id=fp_id,
        location_id=payload.location_id,
        label=payload.label.strip(),
        area_code=(payload.area_code.strip() or location_to_area_code(payload.label)).upper(),
        x_pct=x,
        y_pct=y,
        w_pct=w,
        h_pct=h,
        color=payload.color or "#06b6d4",
    )
    db.add(z)
    db.commit()
    db.refresh(z)
    return {"id": z.id}


@router.put("/{fp_id}/zones/{zone_id}")
def update_zone(fp_id: int, zone_id: int, payload: ZoneUpsert, db: Session = Depends(get_db)) -> dict:
    z = db.get(FloorPlanZone, zone_id)
    if z is None or z.floorplan_id != fp_id:
        raise HTTPException(status_code=404, detail="Zone not found.")
    z.location_id = payload.location_id
    z.label = payload.label.strip()
    z.area_code = (payload.area_code.strip() or location_to_area_code(payload.label)).upper()
    z.x_pct, z.y_pct, z.w_pct, z.h_pct = payload.clamped()
    z.color = payload.color or z.color
    db.commit()
    return {"id": z.id}


@router.delete("/{fp_id}/zones/{zone_id}")
def delete_zone(fp_id: int, zone_id: int, db: Session = Depends(get_db)) -> dict:
    z = db.get(FloorPlanZone, zone_id)
    if z is None or z.floorplan_id != fp_id:
        raise HTTPException(status_code=404, detail="Zone not found.")
    db.delete(z)
    db.commit()
    return {"deleted": zone_id}


@router.put("/{fp_id}/pins")
def upsert_pin(fp_id: int, payload: PinUpsert, db: Session = Depends(get_db)) -> dict:
    if db.get(FloorPlan, fp_id) is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")
    if db.get(Device, payload.device_id) is None:
        raise HTTPException(status_code=404, detail="Device not found.")
    existing = db.scalar(
        select(FloorPlanPin).where(
            FloorPlanPin.floorplan_id == fp_id,
            FloorPlanPin.device_id == payload.device_id,
        )
    )
    if existing:
        existing.x_pct = round(payload.x_pct, 2)
        existing.y_pct = round(payload.y_pct, 2)
        existing.updated_at = datetime.now(timezone.utc)
    else:
        db.add(
            FloorPlanPin(
                floorplan_id=fp_id,
                device_id=payload.device_id,
                x_pct=round(payload.x_pct, 2),
                y_pct=round(payload.y_pct, 2),
            )
        )
    db.commit()
    return {"device_id": payload.device_id, "x_pct": round(payload.x_pct, 2), "y_pct": round(payload.y_pct, 2)}


@router.delete("/{fp_id}/pins")
def clear_all_pins(fp_id: int, db: Session = Depends(get_db)) -> dict:
    if db.get(FloorPlan, fp_id) is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")
    res = db.execute(delete(FloorPlanPin).where(FloorPlanPin.floorplan_id == fp_id))
    db.commit()
    return {"cleared": int(res.rowcount or 0)}


@router.delete("/{fp_id}/pins/{device_id}")
def delete_pin(fp_id: int, device_id: int, db: Session = Depends(get_db)) -> dict:
    db.execute(
        delete(FloorPlanPin).where(
            FloorPlanPin.floorplan_id == fp_id,
            FloorPlanPin.device_id == device_id,
        )
    )
    db.commit()
    return {"deleted_device_id": device_id}


@router.post("/{fp_id}/auto-place")
def auto_place_devices_into_zones(
    fp_id: int,
    rearrange: bool = False,
    db: Session = Depends(get_db),
) -> dict:
    """
    Smart Auto-Place for NetBox devices into Named Location Zones (including overlapping/nested rooms).

    - Processes smaller/nested zones first (e.g. Meeting Room inside Lobby,
      Server Closet inside Engineering, Warehouse Office inside Warehouse).
    - Outer zones automatically avoid placing pins inside overlapping inner zone boxes.
    - Matches linked NetBox Locations + their child location subtrees (unless a child has its own zone).
    - Also matches unlinked zones by normalized name or area_code.
    - When rearrange=False (default): preserves existing pins and only adds unplaced devices.
    - When rearrange=True: re-layouts existing zone-matched pins cleanly after moving/resizing zones.
    """
    fp = db.get(FloorPlan, fp_id)
    if fp is None:
        raise HTTPException(status_code=404, detail="Floor plan not found.")

    zones = db.scalars(
        select(FloorPlanZone).where(FloorPlanZone.floorplan_id == fp_id).order_by(FloorPlanZone.id)
    ).all()
    if not zones:
        return {"placed": 0, "updated": 0, "message": "Add at least one Named Location Zone first."}

    def norm(s: str | None) -> str:
        return "".join(ch for ch in (s or "").lower() if ch.isalnum())

    locations = db.scalars(select(Location)).all()
    children: dict[int, list[int]] = defaultdict(list)
    for loc in locations:
        if loc.parent_id:
            children[loc.parent_id].append(loc.id)

    def resolve_zone_location(z: FloorPlanZone) -> int | None:
        if z.location_id:
            return z.location_id
        key = norm(z.label)
        if not key:
            return None
        cands = [loc for loc in locations if norm(loc.name) == key]
        if fp.site_id:
            cands = [loc for loc in cands if loc.site_id == fp.site_id]
            return cands[0].id if cands else None
        # No site on the plan: only accept an unambiguous name (Yard/Security exist in both phases)
        return cands[0].id if len(cands) == 1 else None

    zone_loc: dict[int, int | None] = {z.id: resolve_zone_location(z) for z in zones}
    zoned_loc_ids = {lid for lid in zone_loc.values() if lid}

    def subtree(root: int) -> set[int]:
        out, stack = {root}, list(children.get(root, []))
        while stack:
            cur = stack.pop()
            if cur in out or cur in zoned_loc_ids:
                continue  # a child with its own zone keeps its own devices
            out.add(cur)
            stack.extend(children.get(cur, []))
        return out

    existing_pins_map: dict[int, FloorPlanPin] = {
        p.device_id: p
        for p in db.scalars(select(FloorPlanPin).where(FloorPlanPin.floorplan_id == fp_id)).all()
    }
    claimed_devices: set[int] = set() if rearrange else set(existing_pins_map.keys())
    all_devices = db.scalars(select(Device).order_by(Device.role_name, Device.name)).all()

    def is_vm(d: Device) -> bool:
        tags = {str(t).strip().lower() for t in (d.tags or [])}
        return "vm" in tags or "virtual machine" in tags

    def role_priority(d: Device) -> tuple[int, str, str]:
        r = (d.role_name or "").lower()
        if any(k in r for k in ("core", "router", "firewall")):
            p = 0
        elif "switch" in r:
            p = 1
        elif any(k in r for k in ("server", "nvr", "storage", "ups")):
            p = 2
        elif any(k in r for k in ("access point", "ap", "radio", "wifi")):
            p = 3
        elif any(k in r for k in ("camera", "cctv")):
            p = 4
        else:
            p = 5
        return (p, r, (d.name or "").lower())

    def zone_area(z: FloorPlanZone) -> float:
        return max(1.0, float(z.w_pct) * float(z.h_pct))

    def overlaps_box(a: FloorPlanZone, b: FloorPlanZone) -> bool:
        return (
            a.x_pct < b.x_pct + b.w_pct
            and a.x_pct + a.w_pct > b.x_pct
            and a.y_pct < b.y_pct + b.h_pct
            and a.y_pct + a.h_pct > b.y_pct
        )

    def point_in_zone(x: float, y: float, box: FloorPlanZone, margin: float = 1.0) -> bool:
        return (
            (box.x_pct - margin) <= x <= (box.x_pct + box.w_pct + margin)
            and (box.y_pct - margin) <= y <= (box.y_pct + box.h_pct + margin)
        )

    def compute_slots(z: FloorPlanZone, count: int, avoid: list[FloorPlanZone]) -> list[tuple[float, float]]:
        pad_x = min(2.6, z.w_pct * 0.12)
        pad_top = min(5.0, max(2.4, z.h_pct * 0.24))  # leave room for zone title badge
        pad_bot = min(2.2, z.h_pct * 0.10)
        usable_w = max(1.5, z.w_pct - pad_x * 2)
        usable_h = max(1.5, z.h_pct - pad_top - pad_bot)
        aspect = max(0.35, usable_w / max(usable_h, 0.5))

        # Try progressively denser grids until we find enough slots outside inner overlapping zones
        for extra_scale in (1.0, 1.35, 1.75, 2.2):
            target = max(count, int(math.ceil(count * extra_scale)))
            cols = max(1, math.ceil(math.sqrt(target * aspect)))
            rows = max(1, math.ceil(target / cols))
            free: list[tuple[float, float]] = []
            for r in range(rows):
                for c in range(cols):
                    x = z.x_pct + pad_x + ((c + 0.5) / cols) * usable_w
                    y = z.y_pct + pad_top + ((r + 0.5) / rows) * usable_h
                    if not avoid or not any(point_in_zone(x, y, inner, 0.8) for inner in avoid):
                        free.append((round(min(98.5, max(1.5, x)), 2), round(min(98.5, max(1.5, y)), 2)))
            if len(free) >= count:
                return free[:count]

        # Fallback if zone is almost completely covered by inner zones
        cols = max(1, math.ceil(math.sqrt(count * aspect)))
        rows = max(1, math.ceil(count / cols))
        return [
            (
                round(min(98.5, max(1.5, z.x_pct + pad_x + (((i % cols) + 0.5) / cols) * usable_w)), 2),
                round(min(98.5, max(1.5, z.y_pct + pad_top + (((i // cols) + 0.5) / rows) * usable_h)), 2),
            )
            for i in range(count)
        ]

    # Sort smallest zones first so nested sub-rooms claim their devices before parent rooms
    ordered_zones = sorted(zones, key=lambda z: (zone_area(z), z.id))

    placed = 0
    updated = 0
    per_zone: list[dict] = []
    for z in ordered_zones:
        root = zone_loc.get(z.id)
        loc_ids = subtree(root) if root else set()
        label_key = norm(z.label)
        code_key = norm(z.area_code)
        matched: list[Device] = []
        for d in all_devices:
            if d.id in claimed_devices or is_vm(d):
                continue
            if loc_ids and d.location_id in loc_ids:
                matched.append(d)
            elif not loc_ids and label_key:
                dev_loc = norm(d.location_name)
                if dev_loc == label_key or (code_key and len(code_key) >= 2 and norm(location_to_area_code(d.location_name)) == code_key and dev_loc):
                    if not fp.site_id or d.site_id == fp.site_id:
                        matched.append(d)

        matched.sort(key=role_priority)
        per_zone.append({"zone": z.label, "placed": len(matched)})
        if not matched:
            continue

        # Any smaller zone overlapping this one should be avoided when laying out this zone's pins
        inner_overlaps = [
            other for other in zones
            if other.id != z.id and zone_area(other) < zone_area(z) and overlaps_box(z, other)
        ]
        slots = compute_slots(z, len(matched), inner_overlaps)

        for d, (x, y) in zip(matched, slots):
            existing = existing_pins_map.get(d.id)
            if existing is not None:
                existing.x_pct = x
                existing.y_pct = y
                existing.updated_at = datetime.now(timezone.utc)
                updated += 1
            else:
                db.add(
                    FloorPlanPin(
                        floorplan_id=fp_id,
                        device_id=d.id,
                        x_pct=x,
                        y_pct=y,
                    )
                )
                placed += 1
            claimed_devices.add(d.id)

    db.commit()
    empty = [p["zone"] for p in per_zone if p["placed"] == 0]
    active_zones = len(per_zone) - len(empty)
    if placed == 0 and updated == 0:
        message = (
            "No new devices matched. Either every matching device is already pinned (use Re-Arrange "
            "to re-layout existing pins), or link each zone to a NetBox Location (empty zones: "
            + ", ".join(empty[:12])
            + ")."
        )
    elif rearrange:
        message = f"Re-arranged {updated} existing pin(s) and placed {placed} new device(s) across {active_zones} zone(s)."
    else:
        message = f"Auto-placed {placed} device(s) into {active_zones} zone(s)."
    return {"placed": placed, "updated": updated, "message": message, "zones": per_zone}
