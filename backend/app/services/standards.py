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


DEFAULT_DEVICE_LABEL_FIELDS = ("location", "ip", "model", "rack", "serial")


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
    width_mm: float = 100.0,
    height_mm: float = 60.0,
    dpi: int = 203,
    fields: list[str] | tuple[str, ...] | None = None,
    show_header: bool = True,
    show_qr: bool = True,
    qr_position: str = "right",
    show_footer_url: bool = True,
    custom_footer: str = "",
    asset_tag: str = "",
    site_name: str = "",
    status: str = "",
) -> str:
    """
    Generate native TSPL2 commands for any thermal label size (30x20mm to 150x120mm) at any custom DPI (72-1200).
    """
    w_mm = max(30.0, min(150.0, float(width_mm)))
    h_mm = max(20.0, min(120.0, float(height_mm)))
    dpi_val = max(72, min(1200, int(dpi)))
    dpmm = max(3.0, min(48.0, dpi_val / 25.4))
    w_dots = int(round(w_mm * dpmm))
    h_dots = int(round(h_mm * dpmm))
    pad = max(8, int(round(2.0 * dpmm)))
    dpmm_i = max(4, int(round(dpmm)))

    brand = _tspl_escape((org_name or get_settings().org_name or "PACER NOC").upper())[:28]
    h = _tspl_escape(hostname)[:28]
    rl = _tspl_escape(role)[:20]
    q = _tspl_escape(qr_url)
    footer_text = _tspl_escape(custom_footer or (qr_url if show_footer_url else ""))
    qr_left = (qr_position or "right").lower() == "left"

    field_values = {
        "location": f"LOC : {_tspl_escape(site_loc or '—')}",
        "ip": f"IP  : {_tspl_escape(ip or 'N/A')}",
        "model": f"HW  : {_tspl_escape(model or 'Unspecified')}",
        "rack": f"RACK: {_tspl_escape(rack_pos or '—')}",
        "serial": f"S/N : {_tspl_escape(serial or '—')}",
        "asset_tag": f"TAG : {_tspl_escape(asset_tag or '—')}",
        "site": f"SITE: {_tspl_escape(site_name or '—')}",
        "status": f"STAT: {_tspl_escape((status or 'active').upper())}",
    }
    selected_fields = list(fields) if fields is not None else list(DEFAULT_DEVICE_LABEL_FIELDS)
    data_lines = [field_values[f] for f in selected_fields if f in field_values]

    compact = w_mm < 75 or h_mm < 45
    header_h = int(round((6.5 if compact else 7.5) * dpmm)) if show_header else 0
    footer_h = int(round((4.5 if compact else 5.5) * dpmm)) if footer_text else 0
    qr_area = int(round((18.0 if compact else 27.0) * dpmm)) if show_qr else 0
    text_x = pad + dpmm_i * 2 + (qr_area + dpmm_i if (show_qr and qr_left) else 0)

    lines = [
        f"SIZE {w_mm:g} mm, {h_mm:g} mm",
        "GAP 2 mm, 0 mm",
        "DIRECTION 1",
        "CLS",
        f"BOX {pad},{pad},{w_dots - pad},{h_dots - pad},{max(2, dpmm_i // 3)}",
    ]

    cur_y = pad + max(6, dpmm_i)
    if show_header:
        hdr_font = "2" if compact else "3"
        lines.append(f'TEXT {pad + dpmm_i * 2},{cur_y},"{hdr_font}",0,1,1,"{brand[:18 if compact else 28]}"')
        if not compact and rl:
            lines.append(f'TEXT {int(w_dots * 0.64)},{cur_y + 2},"2",0,1,1,"{rl}"')
        bar_y = pad + header_h
        lines.append(f"BAR {pad},{bar_y},{w_dots - 2 * pad},{max(2, dpmm_i // 3)}")
        cur_y = bar_y + max(8, int(1.5 * dpmm))

    # Hostname
    host_font = "3" if compact else "4"
    lines.append(f'TEXT {text_x},{cur_y},"{host_font}",0,1,1,"{h[:20 if compact else 28]}"')
    cur_y += int(round((5.0 if compact else 6.8) * dpmm))

    # Dynamic data rows (respecting exact user-chosen field order)
    body_bottom = h_dots - pad - footer_h - dpmm_i
    row_font = "1" if compact else "2"
    max_chars = 24 if compact else (30 if show_qr else 44)
    if data_lines and body_bottom > cur_y:
        available_h = body_bottom - cur_y
        step_y = max(int(round(2.8 * dpmm)), min(int(round(4.4 * dpmm)), available_h // max(1, len(data_lines))))
        for row_text in data_lines:
            if cur_y + int(2.2 * dpmm) > body_bottom:
                break
            lines.append(f'TEXT {text_x},{cur_y},"{row_font}",0,1,1,"{row_text[:max_chars]}"')
            cur_y += step_y

    # QR code positioned cleanly on the left or right side
    if show_qr and q:
        qr_scale = max(1, int(round(dpmm / 8.0)))
        qr_cell = max(2, (3 if (w_mm < 65 or h_mm < 38) else (4 if compact else 6)) * qr_scale)
        qr_x = (pad + dpmm_i * 2) if qr_left else max(pad + dpmm_i * 2, w_dots - pad - qr_area - dpmm_i)
        qr_y = pad + header_h + max(6, int(round(2.5 * dpmm)))
        lines.append(f'QRCODE {qr_x},{qr_y},M,{qr_cell},A,0,M2,S7,"{q}"')

    # Footer bar + text
    if footer_text:
        f_bar_y = h_dots - pad - footer_h
        lines.append(f"BAR {pad},{f_bar_y},{w_dots - 2 * pad},2")
        lines.append(
            f'TEXT {pad + dpmm_i * 2},{f_bar_y + max(4, dpmm_i // 2)},"1",0,1,1,"{footer_text[:34 if compact else 54]}"'
        )

    lines.append(f"PRINT 1,{max(1, copies)}")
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
    width_mm: float = 100.0,
    height_mm: float = 60.0,
    dpi: int = 203,
    show_qr: bool = True,
    show_ports: bool = True,
    show_class: bool = True,
    show_brand: bool = True,
    dual_end: bool = True,
) -> str:
    """
    Generate native TSPL2 commands for cable flag stickers (dual-end 2x per label or single 1x per label)
    at any supported millimeter size and custom DPI (72-1200).
    """
    w_mm = max(40.0, min(150.0, float(width_mm)))
    h_mm = max(20.0, min(120.0, float(height_mm)))
    dpi_val = max(72, min(1200, int(dpi)))
    dpmm = max(3.0, min(48.0, dpi_val / 25.4))
    dpmm_i = max(4, int(round(dpmm)))
    w_dots = int(round(w_mm * dpmm))
    h_dots = int(round(h_mm * dpmm))
    pad = max(8, int(round(1.8 * dpmm)))

    brand = _tspl_escape((org_name or get_settings().org_name or "PACER NOC").upper())[:18]
    gap_mm = max(0.0, min(w_mm * 0.35, float(fold_gap_mm)))
    gap_dots = int(round(gap_mm * dpmm))
    center_x = w_dots // 2
    left_end = max(pad + 80, center_x - gap_dots // 2)
    right_start = min(w_dots - pad - 80, center_x + gap_dots // 2)

    lbl = _tspl_escape(cable_label)[:18]
    cls = _tspl_escape(cable_class)[:8]
    a_line = _tspl_escape(f"A:{side_a} [{port_a}]" if show_ports else f"A:{side_a}")[:24]
    b_line = _tspl_escape(f"B:{side_b} [{port_b}]" if show_ports else f"B:{side_b}")[:24]
    q = _tspl_escape(qr_url)

    def flag_block(y0: int, block_h: int, end_tag: str) -> list[str]:
        y1 = y0 + block_h
        compact = block_h < int(24 * dpmm) or w_mm < 75
        out = [
            f"BOX {pad},{y0},{w_dots - pad},{y1},{max(2, dpmm_i // 3)}",
            f'TEXT {pad + dpmm_i},{y0 + dpmm_i},"{ "2" if compact else "3" }",0,1,1,"{lbl}"',
        ]
        cy = y0 + int(round((4.2 if compact else 6.0) * dpmm))
        if show_class:
            out.append(f'TEXT {pad + dpmm_i},{cy},"1",0,1,1,"[{cls} | {end_tag}]"')
            cy += int(round(3.2 * dpmm))
        out.append(f'TEXT {pad + dpmm_i},{cy},"{ "1" if compact else "2" }",0,1,1,"{a_line[:18 if compact else 24]}"')
        cy += int(round((3.0 if compact else 4.2) * dpmm))
        out.append(f'TEXT {pad + dpmm_i},{cy},"{ "1" if compact else "2" }",0,1,1,"{b_line[:18 if compact else 24]}"')
        if show_brand and y1 - (cy + int(3.0 * dpmm)) > dpmm_i:
            out.append(f'TEXT {pad + dpmm_i},{y1 - int(3.5 * dpmm)},"1",0,1,1,"{brand}"')

        if gap_dots > 0:
            tick = max(8, int(1.6 * dpmm))
            out.extend(
                [
                    f"BAR {left_end},{y0},2,{tick}",
                    f"BAR {left_end},{y1 - tick},2,{tick}",
                    f"BAR {right_start},{y0},2,{tick}",
                    f"BAR {right_start},{y1 - tick},2,{tick}",
                ]
            )

        out.append(f'TEXT {right_start + dpmm_i},{y0 + dpmm_i * 2},"2",0,1,1,"{lbl}"')
        if show_class:
            out.append(f'TEXT {right_start + dpmm_i},{y0 + int(5.5 * dpmm)},"1",0,1,1,"{end_tag}"')
        if show_qr and q:
            qr_scale = max(1, int(round(dpmm / 8.0)))
            qr_cell = max(2, (3 if compact else 4) * qr_scale)
            qr_x = max(right_start + dpmm_i, w_dots - pad - int((16 if compact else 20) * dpmm))
            out.append(f'QRCODE {qr_x},{y0 + int(3.5 * dpmm)},M,{qr_cell},A,0,M2,S7,"{q}"')
        return out

    lines = [
        f"SIZE {w_mm:g} mm, {h_mm:g} mm",
        "GAP 2 mm, 0 mm",
        "DIRECTION 1",
        "CLS",
    ]
    if dual_end:
        half_h = (h_dots - 3 * pad) // 2
        lines.extend(flag_block(pad, half_h, "END A"))
        mid_y = pad + half_h + pad // 2
        lines.append(f"BAR {pad},{mid_y},{w_dots - 2 * pad},2")
        lines.extend(flag_block(mid_y + pad // 2, half_h, "END B"))
    else:
        lines.extend(flag_block(pad, h_dots - 2 * pad, "CABLE"))

    lines.append(f"PRINT 1,{max(1, copies)}")
    return "\n".join(lines)
