from collections import Counter
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Cable, Device, FloorPlan, MonitoringBoard
from app.routers.floorplans import get_floorplan_detail
from app.routers.tools import BulkPingRequest, run_bulk_ping
from app.services.zabbix_client import ZabbixClient, ZabbixClientError

router = APIRouter(prefix="/api/monitoring", tags=["monitoring"])

DEFAULT_LOBBY_WIDGETS = [
    {
        "id": "w-kpi-1",
        "type": "kpi_banner",
        "title": "Live Infrastructure Pulse",
        "col_span": 12,
        "config": {},
    },
    {
        "id": "w-cats-1",
        "type": "zabbix_category_cards",
        "title": "Live Health by Category (CCTVs · Printers · Switches · Servers · NVRs)",
        "col_span": 12,
        "config": {},
    },
    {
        "id": "w-trends-1",
        "type": "live_trend_charts",
        "title": "Live Telemetry Trends (Health · Ping RTT · Alerts)",
        "col_span": 8,
        "config": {},
    },
    {
        "id": "w-charts-1",
        "type": "severity_health_charts",
        "title": "Host Health Donut & Alert Severity Chart",
        "col_span": 4,
        "config": {},
    },
    {
        "id": "w-cctv-wall",
        "type": "zabbix_host_matrix",
        "title": "All CCTV Cameras — Live Individual Status",
        "col_span": 6,
        "config": {"category": "cctv", "group": "", "limit": 150, "only_down": False, "density": "compact"},
    },
    {
        "id": "w-printers-wall",
        "type": "zabbix_host_matrix",
        "title": "All Printers — Live Individual Status",
        "col_span": 6,
        "config": {"category": "printer", "group": "", "limit": 80, "only_down": False, "density": "compact"},
    },
    {
        "id": "w-hosts-all",
        "type": "zabbix_host_matrix",
        "title": "All Monitored Devices — Live Zabbix Wall",
        "col_span": 12,
        "config": {"category": "all", "group": "", "limit": 250, "only_down": False, "density": "compact"},
    },
    {
        "id": "w-incidents-1",
        "type": "zabbix_incident_log",
        "title": "Live Zabbix Recent Incident Log (Open & Resolved)",
        "col_span": 6,
        "config": {"min_severity": 1, "limit": 25, "show_resolved": True},
    },
    {
        "id": "w-problems-1",
        "type": "zabbix_problems",
        "title": "Active Zabbix Alerts & Problems",
        "col_span": 6,
        "config": {"min_severity": 2, "limit": 20},
    },
    {
        "id": "w-metrics-1",
        "type": "zabbix_top_metrics",
        "title": "Top Server CPU & Memory Load (Zabbix Bar Chart)",
        "col_span": 6,
        "config": {"metric": "cpu_pct", "limit": 8},
    },
    {
        "id": "w-pacer-ping-1",
        "type": "pacer_ping_watch",
        "title": "Core Switches, Router & NVRs (Latency Chart + Live Ping)",
        "col_span": 6,
        "config": {"roles": ["Core Switch", "Distribution Switch", "Router", "NVR"]},
    },
    {
        "id": "w-sites-1",
        "type": "site_breakdown",
        "title": "Campus Inventory Diagrams (NetBox)",
        "col_span": 12,
        "config": {},
    },
]


class BoardUpsertRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: str = ""
    resolution_preset: str = "4k_100in"
    width_px: int = Field(default=3840, ge=640, le=7680)
    height_px: int = Field(default=2160, ge=480, le=4320)
    ui_scale: float = Field(default=1.15, ge=0.7, le=2.0)
    refresh_seconds: int = Field(default=30, ge=10, le=600)
    theme: str = "noc_dark"
    header_title: str = "PACER NOC — LIVE NETWORK & INFRASTRUCTURE MONITOR"
    show_clock: bool = True
    carousel_enabled: bool = False
    carousel_seconds: int = Field(default=20, ge=5, le=300)
    widgets: list[dict[str, Any]] = Field(default_factory=list)


def _check_board_access(request: Request, board_id: int) -> None:
    role = getattr(request.state, "user_role", "admin")
    allowed = getattr(request.state, "allowed_tv_boards", [])
    if role != "admin" and allowed and board_id not in allowed:
        raise HTTPException(status_code=403, detail="Your account does not have access to this TV Monitoring board.")


def _serialize_board(b: MonitoringBoard) -> dict:
    return {
        "id": b.id,
        "name": b.name,
        "description": b.description,
        "resolution_preset": b.resolution_preset,
        "width_px": b.width_px,
        "height_px": b.height_px,
        "ui_scale": b.ui_scale,
        "refresh_seconds": b.refresh_seconds,
        "theme": b.theme,
        "header_title": b.header_title,
        "show_clock": b.show_clock,
        "carousel_enabled": b.carousel_enabled,
        "carousel_seconds": b.carousel_seconds,
        "widgets": b.widgets or [],
        "created_at": b.created_at,
        "updated_at": b.updated_at,
    }


@router.get("/zabbix/test")
async def test_zabbix(
    url: str = Query(default=""),
    token: str = Query(default=""),
    settings: Settings = Depends(get_settings),
) -> dict:
    client = ZabbixClient(settings, url_override=url, token_override=token)
    try:
        return await client.test_connection()
    except ZabbixClientError as exc:
        return {"reachable": False, "url": url or settings.zabbix_url, "error": str(exc)}


@router.get("/zabbix/live")
async def get_zabbix_live(
    force: bool = Query(default=False),
    settings: Settings = Depends(get_settings),
) -> dict:
    client = ZabbixClient(settings)
    try:
        return await client.get_live_snapshot(force=force)
    except ZabbixClientError as exc:
        return {
            "connected": False,
            "url": settings.zabbix_url,
            "error": str(exc),
            "summary": {
                "total_hosts": 0,
                "hosts_up": 0,
                "hosts_down": 0,
                "hosts_unknown": 0,
                "health_pct": 0.0,
                "active_problems": 0,
                "critical_problems": 0,
                "severity_counts": {0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0},
            },
            "categories": [],
            "groups": [],
            "hosts": [],
            "problems": [],
            "incidents": [],
        }


@router.get("/zabbix/items")
async def search_zabbix_items(
    host_id: str = Query(default=""),
    q: str = Query(default=""),
    limit: int = Query(default=60, ge=1, le=200),
    settings: Settings = Depends(get_settings),
) -> list[dict]:
    client = ZabbixClient(settings)
    try:
        hids = [host_id.strip()] if host_id.strip() else None
        return await client.search_items(host_ids=hids, search_text=q, limit=limit)
    except ZabbixClientError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/boards")
def list_boards(request: Request, db: Session = Depends(get_db)) -> dict:
    boards = db.scalars(select(MonitoringBoard).order_by(MonitoringBoard.id)).all()
    role = getattr(request.state, "user_role", "admin")
    allowed = getattr(request.state, "allowed_tv_boards", [])
    if role != "admin" and allowed:
        boards = [b for b in boards if b.id in allowed]

    fps = db.scalars(select(FloorPlan).order_by(FloorPlan.name)).all()
    return {
        "boards": [_serialize_board(b) for b in boards],
        "floorplans": [{"id": f.id, "name": f.name} for f in fps],
    }


@router.post("/boards/seed-lobby")
def seed_lobby_tv_board(db: Session = Depends(get_db)) -> dict:
    existing = db.scalar(select(MonitoringBoard).where(MonitoringBoard.name == "Lobby 4K TV Wallboard"))
    if existing:
        return _serialize_board(existing)
    b = MonitoringBoard(
        name="Lobby 4K TV Wallboard",
        description="Always-on 4K UHD wallboard preset for NOC & Lobby large-screen displays.",
        resolution_preset="4k_100in",
        width_px=3840,
        height_px=2160,
        ui_scale=1.15,
        refresh_seconds=30,
        theme="noc_dark",
        header_title="PACER NOC — LIVE NETWORK & INFRASTRUCTURE MONITOR",
        show_clock=True,
        carousel_enabled=False,
        carousel_seconds=20,
        widgets=DEFAULT_LOBBY_WIDGETS,
    )
    db.add(b)
    db.commit()
    db.refresh(b)
    return _serialize_board(b)


@router.post("/boards")
def create_board(req: BoardUpsertRequest, db: Session = Depends(get_db)) -> dict:
    b = MonitoringBoard(
        name=req.name.strip(),
        description=req.description.strip(),
        resolution_preset=req.resolution_preset,
        width_px=req.width_px,
        height_px=req.height_px,
        ui_scale=req.ui_scale,
        refresh_seconds=req.refresh_seconds,
        theme=req.theme,
        header_title=req.header_title.strip() or req.name.strip(),
        show_clock=req.show_clock,
        carousel_enabled=req.carousel_enabled,
        carousel_seconds=req.carousel_seconds,
        widgets=req.widgets or DEFAULT_LOBBY_WIDGETS,
    )
    db.add(b)
    db.commit()
    db.refresh(b)
    return _serialize_board(b)


@router.put("/boards/{board_id}")
def update_board(board_id: int, req: BoardUpsertRequest, db: Session = Depends(get_db)) -> dict:
    b = db.get(MonitoringBoard, board_id)
    if b is None:
        raise HTTPException(status_code=404, detail="Monitoring board not found.")
    b.name = req.name.strip()
    b.description = req.description.strip()
    b.resolution_preset = req.resolution_preset
    b.width_px = req.width_px
    b.height_px = req.height_px
    b.ui_scale = req.ui_scale
    b.refresh_seconds = req.refresh_seconds
    b.theme = req.theme
    b.header_title = req.header_title.strip() or req.name.strip()
    b.show_clock = req.show_clock
    b.carousel_enabled = req.carousel_enabled
    b.carousel_seconds = req.carousel_seconds
    b.widgets = req.widgets
    b.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(b)
    return _serialize_board(b)


@router.delete("/boards/{board_id}")
def delete_board(board_id: int, db: Session = Depends(get_db)) -> dict:
    b = db.get(MonitoringBoard, board_id)
    if b is None:
        raise HTTPException(status_code=404, detail="Monitoring board not found.")
    db.delete(b)
    db.commit()
    return {"deleted": board_id}


@router.get("/live-board/{board_id}")
async def get_live_board_payload(
    board_id: int,
    request: Request,
    force: bool = Query(default=False),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    """
    Single optimized telemetry endpoint for a TV Monitoring Board (safe for locked tv_kiosk users!).
    Returns board config + Zabbix live snapshot + NetBox KPIs + any configured Pacer Ping Watch / FloorPlan / Custom Zabbix Metric widgets.
    """
    _check_board_access(request, board_id)
    board = db.get(MonitoringBoard, board_id)
    if board is None:
        raise HTTPException(status_code=404, detail="Monitoring board not found.")

    # 1. Zabbix Live Snapshot
    zclient = ZabbixClient(settings)
    try:
        zabbix_data = await zclient.get_live_snapshot(force=force)
    except ZabbixClientError as exc:
        zabbix_data = {
            "connected": False,
            "url": settings.zabbix_url,
            "error": str(exc),
            "summary": {
                "total_hosts": 0,
                "hosts_up": 0,
                "hosts_down": 0,
                "hosts_unknown": 0,
                "health_pct": 0.0,
                "active_problems": 0,
                "critical_problems": 0,
                "severity_counts": {0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0},
            },
            "categories": [],
            "groups": [],
            "hosts": [],
            "problems": [],
            "incidents": [],
        }

    # 2. NetBox cached inventory summary
    devices = db.scalars(select(Device)).all()
    cables_cnt = len(db.scalars(select(Cable.id)).all())
    site_counts = Counter(d.site_name or "Unassigned" for d in devices)
    role_counts = Counter(d.role_name or "Other" for d in devices)
    switches_cnt = sum(1 for d in devices if "switch" in (d.role_name or "").lower() or "router" in (d.role_name or "").lower())

    netbox_summary = {
        "total_devices": len(devices),
        "switches_and_routers": switches_cnt,
        "total_cables": cables_cnt,
        "by_site": [{"label": k, "count": v} for k, v in site_counts.most_common(8)],
        "by_role": [{"label": k, "count": v} for k, v in role_counts.most_common(10)],
    }

    # 3. Widget-specific live enrichments (Pacer Ping Watch, Custom Zabbix Items, Embedded FloorPlan)
    widget_data: dict[str, Any] = {}
    for w in board.widgets or []:
        wid = str(w.get("id", ""))
        wtype = str(w.get("type", ""))
        cfg = w.get("config") or {}

        if wtype == "pacer_ping_watch":
            roles = [r.lower() for r in (cfg.get("roles") or ["Core Switch", "Distribution Switch", "Router", "NVR"])]
            watch_ids = [
                d.id
                for d in devices
                if d.primary_ip4 and (not roles or (d.role_name or "").lower() in roles)
            ][:40]
            if watch_ids:
                ping_res = await run_bulk_ping(BulkPingRequest(device_ids=watch_ids, count=1, timeout_sec=1), db=db)
                widget_data[wid] = ping_res
            else:
                widget_data[wid] = {"summary": {"total": 0, "online": 0, "offline": 0}, "results": []}

        elif wtype == "zabbix_custom_metric" and zabbix_data.get("connected"):
            search_q = str(cfg.get("search") or "").strip()
            host_id = str(cfg.get("host_id") or "").strip()
            if search_q or host_id:
                try:
                    items = await zclient.search_items(
                        host_ids=[host_id] if host_id else None,
                        search_text=search_q,
                        limit=int(cfg.get("limit") or 12),
                    )
                    widget_data[wid] = {"items": items}
                except ZabbixClientError as exc:
                    widget_data[wid] = {"items": [], "error": str(exc)}

        elif wtype == "floorplan_live":
            fp_id = cfg.get("floorplan_id")
            if fp_id:
                try:
                    fp_detail = get_floorplan_detail(int(fp_id), db=db)
                    pin_ids = [p["device_id"] for p in fp_detail.get("pins", [])][:60]
                    pin_pings = {}
                    if pin_ids:
                        pr = await run_bulk_ping(BulkPingRequest(device_ids=pin_ids, count=1, timeout_sec=1), db=db)
                        pin_pings = {r["device_id"]: r for r in pr["results"]}
                    widget_data[wid] = {"floorplan": fp_detail, "pings": pin_pings}
                except HTTPException:
                    widget_data[wid] = {"error": "Floor plan not found"}

    return {
        "board": _serialize_board(board),
        "zabbix": zabbix_data,
        "netbox": netbox_summary,
        "widget_data": widget_data,
        "server_time_iso": datetime.now(timezone.utc).isoformat(),
    }
