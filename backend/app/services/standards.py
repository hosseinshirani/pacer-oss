"""
Pacer NOC Taxonomy, Cable/Device Labeling, 1G Bottleneck & TSC TTP-244 PRO Engine.
"""

from __future__ import annotations

import io
import re

import qrcode
import qrcode.image.svg

from app.config import get_settings

# 10/100 Mbps Fast Ethernet IP Phone models that throttle downstream daisy-chained PCs to 100 Mbps
FAST_ETHERNET_100M_PHONE_MODELS = {
    "gxp1610",
    "gxp1615",
    "gxp1620",
    "gxp1625",
    "grp2601",
    "grp2601p",
    "grp2602",
    "grp2602p",
    "grp2602w",
}

LOCATION_AREA_CODES: dict[str, str] = {
    "it": "IT",
    "noc": "NOC",
    "server room": "SRV",
    "datacenter": "DC",
    "data center": "DC",
    "mdf": "MDF",
    "idf": "IDF",
    "lobby": "LBY",
    "reception": "RCP",
    "warehouse": "WH",
    "storage": "STG",
    "security": "SEC",
    "engineering": "ENG",
    "finance": "FIN",
    "hr": "HR",
    "sales": "SAL",
    "operations": "OPS",
    "support": "SUP",
    "conference room": "CNF",
    "meeting room": "MTG",
    "lab": "LAB",
    "office": "OFC",
    "yard": "YRD",
    "outside": "OUT",
    "kitchen": "KIT",
}

ROLE_TYPE_CODES: dict[str, str] = {
    "core switch": "CSW",
    "distribution switch": "DSW",
    "access switch": "USW",
    "router": "RT",
    "firewall": "FW",
    "access point": "AP",
    "radio": "RAD",
    "server": "SRV",
    "virtual machine": "VM",
    "storage": "NAS",
    "nvr": "NVR",
    "workstation": "PC",
    "ipp": "IPP",
    "cctv": "CAM",
    "printer": "PRT",
    "endpoint": "END",
    "patch panel": "PP",
    "power module": "PM",
    "cable manager": "CM",
    "gateway": "GW",
}

CABLE_CLASS_META: dict[str, dict[str, str]] = {
    "TRK": {"name": "Backbone / Trunk", "jacket": "Blue / Yellow", "hex": "#2196f3"},
    "SRV": {"name": "Server / Storage / NVR", "jacket": "Green / Purple", "hex": "#4caf50"},
    "ACC": {"name": "Access / Desk / Endpoint", "jacket": "Gray / White", "hex": "#9e9e9e"},
    "CAM": {"name": "CCTV Security Drop", "jacket": "Red / Black", "hex": "#f44336"},
    "PWR": {"name": "Rack Power / PDU", "jacket": "Black", "hex": "#334155"},
}

STANDARD_HOSTNAME_RE = re.compile(r"^(?:[A-Z0-9]{2,4}-[A-Z0-9]{2,4}-[A-Z]{2,4}\d{2,3}|VM-[A-Z0-9-]+\d{2})$")
STANDARD_CABLE_RE = re.compile(r"^[A-Z0-9]{2,4}-(?:TRK|SRV|ACC|CAM|PWR)-\d{3,}$")


def _auto_abbreviate(text: str, default: str, max_len: int = 3) -> str:
    """Derive a clean 2-3 character uppercase code from any Site or Location name."""
    cleaned = re.sub(r"[^A-Za-z0-9\s-]", " ", (text or "").strip())
    tokens = [t for t in re.split(r"[\s-]+", cleaned) if t]
    if not tokens:
        return default
    if len(tokens) == 1:
        tok = tokens[0].upper()
        if 2 <= len(tok) <= max_len:
            return tok
        return tok[:max_len] if len(tok) >= 2 else (tok + "X")[:2]
    # Multi-word: take initials (up to max_len)
    initials = "".join(t[0].upper() for t in tokens[:max_len])
    return initials if len(initials) >= 2 else default


def site_to_code(site_name: str) -> str:
    s = (site_name or "").strip()
    if not s:
        return "HQ"
    low = s.lower()
    if low in ("hq", "headquarters", "main", "main campus", "primary"):
        return "HQ"
    if low in ("dc", "datacenter", "data center"):
        return "DC"
    return _auto_abbreviate(s, default="HQ", max_len=3)


def location_to_area_code(location_name: str, device_name: str = "") -> str:
    loc = (location_name or "").strip().lower()
    if loc in LOCATION_AREA_CODES:
        return LOCATION_AREA_CODES[loc]
    if loc:
        return _auto_abbreviate(location_name, default="GEN", max_len=3)
    # Try extracting department/area code from existing <SITE>-<AREA>-<TYPE> hostname
    m = re.match(r"^[A-Z0-9]{2,4}-([A-Z]{2,4})-", (device_name or "").upper())
    if m:
        return m.group(1)
    return "GEN"


def role_to_type_code(role_name: str, device_name: str = "", is_vm: bool = False) -> str:
    if is_vm:
        return "VM"
    up_name = (device_name or "").upper()
    r = (role_name or "").strip().lower()
    if r == "workstation" and ("-LP" in up_name or "LAPTOP" in up_name):
        return "LP"
    if r == "endpoint" and "ATTEND" in up_name:
        return "ATT"
    return ROLE_TYPE_CODES.get(r, "END")


def is_100m_phone_model(model: str) -> bool:
    m = (model or "").strip().lower()
    return m in FAST_ETHERNET_100M_PHONE_MODELS


def classify_cable(a_role: str, b_role: str, a_site: str, b_site: str) -> tuple[str, str, str]:
    """Return (site_code, class_code, netbox_hex_color)."""
    sc = site_to_code(a_site or b_site)
    roles = {(a_role or "").strip().lower(), (b_role or "").strip().lower()}
    infra_roles = {"core switch", "distribution switch", "router", "firewall", "radio"}
    srv_roles = {"server", "storage", "nvr"}

    if "cctv" in roles:
        return sc, "CAM", "f44336"
    if roles & srv_roles:
        return sc, "SRV", "4caf50"
    if roles <= infra_roles and any(r in infra_roles for r in roles):
        return sc, "TRK", "2196f3"
    return sc, "ACC", "9e9e9e"


def make_qr_svg(data: str, box_size: int = 8, border: int = 1) -> str:
    """Generate a compact, crisp, print-ready vector SVG QR string (ideal for 203 DPI thermal transfer)."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=box_size,
        border=border,
    )
    qr.add_data(data)
    qr.make(fit=True)
    img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
    buf = io.BytesIO()
    img.save(buf)
    svg_text = buf.getvalue().decode("utf-8")
    # Strip XML declaration so it embeds cleanly inline in HTML/React
    svg_text = re.sub(r"^<\?xml[^>]*\?>\s*", "", svg_text).strip()
    return svg_text


def _tspl_escape(val: str) -> str:
    return (val or "").replace("\\", "/").replace('"', "'").strip()


def build_device_tspl(
    hostname: str,
    role: str,
    site_loc: str,
    ip: str,
    model: str,
    rack_pos: str,
    serial: str,
    qr_url: str,
    copies: int = 1,
    org_name: str = "",
) -> str:
    """
    Generate native TSPL2 commands for TSC TTP-244 PRO (203 DPI = 8 dots/mm -> 800 x 480 dots for 100mm x 60mm).
    """
    brand = _tspl_escape((org_name or get_settings().org_name or "PACER NOC").upper())[:28]
    h = _tspl_escape(hostname)[:28]
    rl = _tspl_escape(role)[:24]
    sl = _tspl_escape(site_loc)[:38]
    ip_s = _tspl_escape(ip or "N/A")[:24]
    md = _tspl_escape(model or "Unspecified")[:34]
    rk = _tspl_escape(rack_pos or "—")[:24]
    sn = _tspl_escape(serial or "—")[:24]
    q = _tspl_escape(qr_url)

    lines = [
        "SIZE 100 mm, 60 mm",
        "GAP 2 mm, 0 mm",
        "DIRECTION 1",
        "CLS",
        "BOX 16,16,784,464,4",
        "BAR 16,76,768,4",
        f'TEXT 32,32,"3",0,1,1,"{brand}"',
        f'TEXT 520,34,"2",0,1,1,"{rl}"',
        f'TEXT 32,100,"4",0,1,1,"{h}"',
        f'TEXT 32,158,"2",0,1,1,"LOC : {sl}"',
        f'TEXT 32,194,"2",0,1,1,"IP  : {ip_s}"',
        f'TEXT 32,230,"2",0,1,1,"HW  : {md}"',
        f'TEXT 32,266,"2",0,1,1,"RACK: {rk}"',
        f'TEXT 32,302,"2",0,1,1,"S/N : {sn}"',
        "BAR 32,346,480,2",
        'TEXT 32,366,"1",0,1,1,"SCAN QR FOR PACER LIVE DIAGNOSTICS & PORT TRACE"',
        f'TEXT 32,394,"1",0,1,1,"{q[:54]}"',
        f'QRCODE 548,110,M,6,A,0,M2,S7,"{q}"',
        f"PRINT 1,{max(1, copies)}",
    ]
    return "\n".join(lines)


def build_cable_tspl(
    cable_label: str,
    cable_class: str,
    side_a: str,
    port_a: str,
    side_b: str,
    port_b: str,
    qr_url: str,
    copies: int = 1,
    fold_gap_mm: float = 12.0,
    org_name: str = "",
) -> str:
    """
    Generate native TSPL2 commands for TSC TTP-244 PRO 100mm x 60mm split into TWO 100mm x 30mm
    fold-over flag stickers (Top = Side A, Bottom = Side B; cut along Y=240 dots).
    Leaves a blank center fold gap (`fold_gap_mm`, default 12mm = ~96 dots at 203 DPI) so the sticker
    bends cleanly over the cable: Left Wing = Cable ID & A/B ports, Center = blank wrap gap, Right Wing = ID + QR.
    """
    brand = _tspl_escape((org_name or get_settings().org_name or "PACER NOC").upper())[:18]
    gap_mm = max(0.0, min(24.0, float(fold_gap_mm)))
    gap_dots = int(round(gap_mm * 8))  # 203 DPI = 8 dots/mm
    center_x = 400
    left_end = max(240, center_x - gap_dots // 2)
    right_start = min(560, center_x + gap_dots // 2)

    lbl = _tspl_escape(cable_label)[:18]
    cls = _tspl_escape(cable_class)[:8]
    a_line = _tspl_escape(f"A:{side_a} [{port_a}]")[:24]
    b_line = _tspl_escape(f"B:{side_b} [{port_b}]")[:24]
    q = _tspl_escape(qr_url)
    qr_x = max(right_start + 12, 626)

    def half_block(y0: int, end_tag: str) -> list[str]:
        y1 = y0 + 216
        out = [
            f"BOX 16,{y0},784,{y1},3",
            # Left wing (Side 1 of folded flag)
            f'TEXT 26,{y0 + 14},"3",0,1,1,"{lbl}"',
            f'TEXT 26,{y0 + 54},"1",0,1,1,"[{cls} | {end_tag}]"',
            f'TEXT 26,{y0 + 84},"2",0,1,1,"{a_line}"',
            f'TEXT 26,{y0 + 120},"2",0,1,1,"{b_line}"',
            f'TEXT 26,{y0 + 168},"1",0,1,1,"{brand}"',
        ]
        # Subtle fold guide ticks at top & bottom of the blank center cable-bend zone
        if gap_dots > 0:
            out.extend(
                [
                    f"BAR {left_end},{y0},2,14",
                    f"BAR {left_end},{y1 - 14},2,14",
                    f"BAR {right_start},{y0},2,14",
                    f"BAR {right_start},{y1 - 14},2,14",
                ]
            )
        # Right wing (Side 2 of folded flag: Label + Scannable QR)
        out.extend(
            [
                f'TEXT {right_start + 10},{y0 + 16},"2",0,1,1,"{lbl}"',
                f'TEXT {right_start + 10},{y0 + 48},"1",0,1,1,"{end_tag}"',
                f'TEXT {right_start + 10},{y0 + 168},"1",0,1,1,"SCAN PACER"',
                f'QRCODE {qr_x},{y0 + 38},M,4,A,0,M2,S7,"{q}"',
            ]
        )
        return out

    lines = [
        "SIZE 100 mm, 60 mm",
        "GAP 2 mm, 0 mm",
        "DIRECTION 1",
        "CLS",
        *half_block(12, "END A"),
        # Center cut line (Y = 240)
        "BAR 16,239,768,2",
        *half_block(252, "END B"),
        f"PRINT 1,{max(1, copies)}",
    ]
    return "\n".join(lines)
