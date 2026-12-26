from collections import defaultdict
import re
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Cable, Device, Interface
from app.services.path_trace import classify_tier, is_passthrough_capable, tier_rank
from app.services.standards import (
    CABLE_CLASS_META,
    STANDARD_CABLE_RE,
    STANDARD_HOSTNAME_RE,
    build_cable_tspl,
    build_device_tspl,
    classify_cable,
    location_to_area_code,
    make_qr_svg,
    role_to_type_code,
    site_to_code,
)

router = APIRouter(prefix="/api/labels", tags=["labels"])


def compute_device_suggestions(devices: list[Device], vnic_device_ids: set[int]) -> dict[int, str]:
    """Deterministically assign <SITE>-<AREA>-<TYPE><NN> suggestions across inventory."""
    counters: dict[tuple[str, str, str], int] = defaultdict(int)
    out: dict[int, str] = {}

    for d in sorted(devices, key=lambda x: x.id):
        up = (d.name or "").strip().upper()
        if STANDARD_HOSTNAME_RE.match(up) and " " not in d.name:
            out[d.id] = up
            continue

        is_vm = d.id in vnic_device_ids or "VM" in (d.tags or [])
        if is_vm:
            clean = re.sub(r"[^A-Z0-9]+", "-", up).strip("-")
            clean = re.sub(r"^(?:VM-|NODE-)", "", clean)
            clean = re.sub(r"-SRV$", "", clean)
            out[d.id] = f"VM-{clean[:14]}"
            continue

        sc = site_to_code(d.site_name)
        ac = location_to_area_code(d.location_name, d.name)
        tc = role_to_type_code(d.role_name, d.name, is_vm=False)

        # Preserve existing trailing sequence number if already formatted like FA-FIN-PC04
        m_legacy = re.match(r"^(?:FA|F1|F2|TE|IS)-([A-Z0-9]{2,4})-(PC|LP)(\d{1,3})$", up)
        if m_legacy:
            dept, kind, num_s = m_legacy.group(1), m_legacy.group(2), m_legacy.group(3)
            seq = int(num_s)
            key = (sc, dept, kind)
            counters[key] = max(counters[key], seq)
            out[d.id] = f"{sc}-{dept}-{kind}{seq:02d}"
            continue

        key = (sc, ac, tc)
        counters[key] += 1
        out[d.id] = f"{sc}-{ac}-{tc}{counters[key]:02d}"

    return out


def build_normalized_cables(
    cables: list[Cable],
    dev_map: dict[int, Device],
    settings: Settings,
) -> list[dict]:
    """
    Normalize all cables so Side A is ALWAYS Upstream and Side B is ALWAYS Downstream,
    and compute deterministic standard cable IDs (<SITE>-<CLASS>-<NNN>).
    """
    counters: dict[tuple[str, str], int] = defaultdict(int)
    for c in cables:
        lbl = (c.label or "").strip().upper()
        m = re.match(r"^([A-Z0-9]{2,4})-([A-Z]{3})-(\d{3,})$", lbl)
        if m:
            key = (m.group(1), m.group(2))
            counters[key] = max(counters[key], int(m.group(3)))

    rows: list[dict] = []
    for c in sorted(cables, key=lambda x: x.id):
        da = dev_map.get(c.a_device_id) if c.a_device_id else None
        db_dev = dev_map.get(c.b_device_id) if c.b_device_id else None

        rank_a = tier_rank(classify_tier(da, settings), is_passthrough_capable(da)) if da else 99
        rank_b = tier_rank(classify_tier(db_dev, settings), is_passthrough_capable(db_dev)) if db_dev else 99

        # Swap if Side B is strictly closer to Core than Side A
        if rank_b < rank_a:
            up_dev, up_name, up_port = db_dev, c.b_device_name, c.b_termination_name
            dn_dev, dn_name, dn_port = da, c.a_device_name, c.a_termination_name
        else:
            up_dev, up_name, up_port = da, c.a_device_name, c.a_termination_name
            dn_dev, dn_name, dn_port = db_dev, c.b_device_name, c.b_termination_name

        up_role = up_dev.role_name if up_dev else ""
        dn_role = dn_dev.role_name if dn_dev else ""
        up_site = up_dev.site_name if up_dev else ""
        dn_site = dn_dev.site_name if dn_dev else ""

        sc, cc, color_hex = classify_cable(up_role, dn_role, up_site, dn_site)
        cur_lbl = (c.label or "").strip()
        if cur_lbl and STANDARD_CABLE_RE.match(cur_lbl.upper()):
            suggested = cur_lbl.upper()
        else:
            counters[(sc, cc)] += 1
            suggested = f"{sc}-{cc}-{counters[(sc, cc)]:03d}"

        meta = CABLE_CLASS_META.get(cc, CABLE_CLASS_META["ACC"])
        effective = cur_lbl or suggested

        rows.append(
            {
                "id": c.id,
                "current_label": cur_lbl,
                "suggested_label": suggested,
                "effective_label": effective,
                "is_labeled": bool(cur_lbl),
                "is_standard": bool(cur_lbl and STANDARD_CABLE_RE.match(cur_lbl.upper())),
                "site_code": sc,
                "cable_class": cc,
                "class_title": meta["name"],
                "jacket_color": meta["jacket"],
                "suggested_color_hex": color_hex,
                "current_color": c.color or "",
                "status": c.status,
                "type": c.type,
                "side_a_device_id": up_dev.id if up_dev else None,
                "side_a_device": up_name or "Unknown",
                "side_a_port": up_port or "?",
                "side_a_role": up_role,
                "side_a_location": up_dev.location_name if up_dev else "",
                "side_a_rack": up_dev.rack_name if up_dev else "",
                "side_b_device_id": dn_dev.id if dn_dev else None,
                "side_b_device": dn_name or "Unknown",
                "side_b_port": dn_port or "?",
                "side_b_role": dn_role,
                "side_b_location": dn_dev.location_name if dn_dev else "",
                "side_b_rack": dn_dev.rack_name if dn_dev else "",
            }
        )
    return rows


@router.get("/qr.svg")
def render_qr_svg(data: str = Query(..., min_length=1, max_length=600)) -> Response:
    svg = make_qr_svg(data)
    return Response(content=svg, media_type="image/svg+xml")


@router.get("/devices")
def list_device_labels(
    q: str = Query(default="", max_length=200),
    site_id: int | None = Query(default=None),
    role_id: int | None = Query(default=None),
    ids: str = Query(default=""),
    public_url: str = Query(default=""),
    use_standard_names: bool = Query(default=False),
    width_mm: float = Query(default=100.0, ge=20.0, le=600.0),
    height_mm: float = Query(default=60.0, ge=15.0, le=600.0),
    dpi: int = Query(default=203, ge=72, le=1200),
    org_name: str = Query(default="", max_length=60),
    fields: str = Query(default="location,ip,model,rack,serial"),
    show_header: bool = Query(default=True),
    show_qr: bool = Query(default=True),
    qr_position: str = Query(default="right"),
    show_footer_url: bool = Query(default=True),
    custom_footer: str = Query(default="", max_length=80),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[dict]:
    all_devices = db.scalars(select(Device).order_by(Device.name)).all()
    vnic_ids = set(
        db.scalars(select(Interface.device_id).where(Interface.name == "vNIC0")).all()
    )
    suggestions = compute_device_suggestions(all_devices, vnic_ids)

    base = (public_url.strip() or settings.public_base_url).rstrip("/")
    id_filter = {int(x) for x in ids.split(",") if x.strip().isdigit()}
    term = q.strip().lower()
    field_list = [f.strip().lower() for f in fields.split(",") if f.strip()]

    out: list[dict] = []
    for d in all_devices:
        if id_filter and d.id not in id_filter:
            continue
        if site_id is not None and d.site_id != site_id:
            continue
        if role_id is not None and d.role_id != role_id:
            continue
        suggested = suggestions.get(d.id, d.name)
        if term:
            hay = f"{d.name} {suggested} {d.primary_ip4} {d.location_name} {d.rack_name} {d.role_name} {d.device_type_model} {d.serial}".lower()
            if term not in hay:
                continue

        display_hostname = suggested if use_standard_names else d.name
        # Encode numeric ID or current name so QR works immediately even before NetBox rename
        qr_target = f"{base}/q/{d.id}" if use_standard_names and suggested != d.name else f"{base}/q/{urllib_quote(d.name)}"
        site_loc = " / ".join(p for p in [site_to_code(d.site_name), d.location_name] if p)
        rack_pos = " · ".join(p for p in [d.rack_name, d.rack_position] if p)
        hw_model = " ".join(p for p in [d.manufacturer_name, d.device_type_model] if p).strip()

        out.append(
            {
                "id": d.id,
                "name": d.name,
                "suggested_name": suggested,
                "display_hostname": display_hostname,
                "is_standard_name": bool(STANDARD_HOSTNAME_RE.match(d.name) and " " not in d.name),
                "role_name": d.role_name,
                "site_id": d.site_id,
                "site_name": d.site_name,
                "site_code": site_to_code(d.site_name),
                "location_name": d.location_name,
                "rack_name": d.rack_name,
                "rack_position": d.rack_position,
                "primary_ip4": (d.primary_ip4 or "").split("/")[0],
                "hardware_model": hw_model,
                "serial": d.serial,
                "asset_tag": d.asset_tag,
                "status": d.status,
                "qr_url": qr_target,
                "qr_svg": make_qr_svg(qr_target),
                "tspl": build_device_tspl(
                    hostname=display_hostname,
                    role=d.role_name,
                    site_loc=site_loc,
                    ip=(d.primary_ip4 or "").split("/")[0],
                    model=hw_model,
                    rack_pos=rack_pos,
                    serial=d.serial or d.asset_tag,
                    qr_url=qr_target,
                    org_name=org_name,
                    width_mm=width_mm,
                    height_mm=height_mm,
                    dpi=dpi,
                    fields=field_list,
                    show_header=show_header,
                    show_qr=show_qr,
                    qr_position=qr_position,
                    show_footer_url=show_footer_url,
                    custom_footer=custom_footer,
                    asset_tag=d.asset_tag,
                    site_name=d.site_name,
                    status=d.status,
                ),
            }
        )
    return out


def urllib_quote(val: str) -> str:
    return quote(val, safe="-_.")


@router.get("/cables")
def list_cable_labels(
    q: str = Query(default="", max_length=200),
    site_code: str = Query(default=""),
    cable_class: str = Query(default=""),
    device_id: int | None = Query(default=None),
    unlabeled_only: bool = Query(default=False),
    public_url: str = Query(default=""),
    fold_gap_mm: float = Query(default=12.0, ge=0.0, le=24.0),
    width_mm: float = Query(default=100.0, ge=20.0, le=600.0),
    height_mm: float = Query(default=60.0, ge=15.0, le=600.0),
    dpi: int = Query(default=203, ge=72, le=1200),
    org_name: str = Query(default="", max_length=60),
    show_qr: bool = Query(default=True),
    show_ports: bool = Query(default=True),
    show_class: bool = Query(default=True),
    show_brand: bool = Query(default=True),
    dual_end: bool = Query(default=True),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> list[dict]:
    devices = db.scalars(select(Device)).all()
    dev_map = {d.id: d for d in devices}
    cables = db.scalars(select(Cable)).all()
    norm = build_normalized_cables(cables, dev_map, settings)

    base = (public_url.strip() or settings.public_base_url).rstrip("/")
    term = q.strip().lower()
    out: list[dict] = []

    for row in norm:
        if site_code and row["site_code"] != site_code.upper():
            continue
        if cable_class and row["cable_class"] != cable_class.upper():
            continue
        if unlabeled_only and row["is_labeled"]:
            continue
        if device_id is not None and device_id not in (row["side_a_device_id"], row["side_b_device_id"]):
            continue
        if term:
            hay = (
                f"{row['effective_label']} {row['current_label']} {row['side_a_device']} "
                f"{row['side_a_port']} {row['side_b_device']} {row['side_b_port']} "
                f"{row['side_a_location']} {row['side_b_location']} {row['side_a_rack']}"
            ).lower()
            if term not in hay:
                continue

        # Encode /q/cable/<id> when unlabeled in NetBox, or /q/cable/<label> once labeled (resolver handles BOTH!)
        qr_key = row["current_label"] if row["is_labeled"] else str(row["id"])
        qr_target = f"{base}/q/cable/{urllib_quote(qr_key)}"
        out.append(
            {
                **row,
                "qr_url": qr_target,
                "qr_svg": make_qr_svg(qr_target),
                "tspl": build_cable_tspl(
                    cable_label=row["effective_label"],
                    cable_class=row["cable_class"],
                    side_a=row["side_a_device"],
                    port_a=row["side_a_port"],
                    side_b=row["side_b_device"],
                    port_b=row["side_b_port"],
                    qr_url=qr_target,
                    fold_gap_mm=fold_gap_mm,
                    org_name=org_name,
                    width_mm=width_mm,
                    height_mm=height_mm,
                    dpi=dpi,
                    show_qr=show_qr,
                    show_ports=show_ports,
                    show_class=show_class,
                    show_brand=show_brand,
                    dual_end=dual_end,
                ),
            }
        )
    return out


@router.get("/cables/resolve/{identifier}")
def resolve_cable_qr(
    identifier: str,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    devices = db.scalars(select(Device)).all()
    dev_map = {d.id: d for d in devices}
    cables = db.scalars(select(Cable)).all()
    norm = build_normalized_cables(cables, dev_map, settings)

    key = identifier.strip().lower()
    match = None
    if key.isdigit():
        cid = int(key)
        match = next((r for r in norm if r["id"] == cid), None)
    if match is None:
        match = next(
            (
                r
                for r in norm
                if r["current_label"].lower() == key or r["suggested_label"].lower() == key
            ),
            None,
        )
    if match is None:
        raise HTTPException(status_code=404, detail=f"No cable matching '{identifier}' found.")

    qr_target = f"{settings.public_base_url}/q/cable/{urllib_quote(match['current_label'] or str(match['id']))}"
    return {
        **match,
        "qr_url": qr_target,
        "qr_svg": make_qr_svg(qr_target),
    }
