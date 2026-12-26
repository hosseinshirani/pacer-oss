import asyncio
import ipaddress
import re
import time
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Device
from app.services.path_trace import is_switch_device
from app.services.remote_ssh import detect_network_vendor, remote_ping, remote_traceroute

router = APIRouter(prefix="/api/tools", tags=["tools"])
HOST_RE = re.compile(r"^[A-Za-z0-9.-]{1,253}$")


class PingRequest(BaseModel):
    target: str
    count: int = Field(default=4, ge=1, le=10)
    source_device_id: Optional[int] = None
    source_interface: str = ""
    ssh_username: str = ""
    ssh_password: str = ""
    ssh_enable_password: str = ""


class BulkPingRequest(BaseModel):
    device_ids: list[int] = Field(default_factory=list, max_length=200)
    count: int = Field(default=2, ge=1, le=4)
    timeout_sec: int = Field(default=1, ge=1, le=3)


class TracerouteRequest(BaseModel):
    target: str
    max_hops: int = Field(default=15, ge=1, le=30)
    source_device_id: Optional[int] = None
    source_interface: str = ""
    ssh_username: str = ""
    ssh_password: str = ""
    ssh_enable_password: str = ""


def _sanitize(raw: str) -> str:
    host = raw.strip().split("/")[0]
    try:
        ipaddress.ip_address(host)
        return host
    except ValueError:
        if HOST_RE.match(host) and not host.startswith("-"):
            return host
    raise HTTPException(status_code=400, detail=f"Invalid target: {raw}")


async def _icmp_probe(host: str, count: int = 2, timeout_sec: int = 1) -> dict:
    proc = await asyncio.create_subprocess_exec(
        "ping",
        "-c",
        str(count),
        "-W",
        str(timeout_sec),
        host,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=count * (timeout_sec + 1) + 4)
    except asyncio.TimeoutError:
        proc.kill()
        return {
            "reachable": False,
            "packet_loss_pct": 100.0,
            "rtt_ms": None,
            "raw_output": "Ping timed out.",
        }
    text = out.decode(errors="replace") or err.decode(errors="replace")
    loss = re.search(r"(\d+(?:\.\d+)?)% packet loss", text)
    rtt = re.search(r"min/avg/max/mdev = ([\d.]+)/([\d.]+)/([\d.]+)/([\d.]+)", text)
    return {
        "reachable": proc.returncode == 0,
        "packet_loss_pct": float(loss.group(1)) if loss else (0.0 if proc.returncode == 0 else 100.0),
        "rtt_ms": {
            "min": float(rtt.group(1)),
            "avg": float(rtt.group(2)),
            "max": float(rtt.group(3)),
        }
        if rtt
        else None,
        "raw_output": text,
    }


@router.get("/sources")
def list_diagnostic_sources(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Return local pacer-server + all Cisco/MikroTik switches & routers with management IPs."""
    devices = db.scalars(select(Device).where(Device.primary_ip4 != "").order_by(Device.name)).all()
    remote_sources = []
    for d in devices:
        if is_switch_device(d, settings):
            vendor = detect_network_vendor(
                d.manufacturer_name, d.device_type_model, d.platform_name, d.role_name, d.name
            )
            remote_sources.append(
                {
                    "id": d.id,
                    "name": d.name,
                    "ip": (d.primary_ip4 or "").split("/")[0],
                    "role": d.role_name,
                    "vendor": vendor,
                    "model": d.device_type_model,
                }
            )
    return {
        "ssh_defaults_configured": bool(settings.network_ssh_username.strip() and settings.network_ssh_password),
        "default_ssh_username": settings.network_ssh_username.strip(),
        "sources": remote_sources,
    }


def _resolve_remote_context(
    source_device_id: int,
    ssh_username: str,
    ssh_password: str,
    ssh_enable_password: str,
    db: Session,
    settings: Settings,
) -> tuple[Device, str, str, str, str, str]:
    dev = db.get(Device, source_device_id)
    if dev is None:
        raise HTTPException(status_code=404, detail=f"Source device #{source_device_id} not found.")
    src_ip = (dev.primary_ip4 or "").split("/")[0].strip()
    if not src_ip:
        raise HTTPException(status_code=400, detail=f"{dev.name} has no Primary IPv4 in NetBox.")

    user = ssh_username.strip() or settings.network_ssh_username.strip()
    pw = ssh_password or settings.network_ssh_password
    en_pw = ssh_enable_password or settings.network_ssh_enable_password or pw
    if not user or not pw:
        raise HTTPException(
            status_code=400,
            detail="Enter SSH username & password (or configure NETWORK_SSH_USERNAME / NETWORK_SSH_PASSWORD in .env).",
        )
    vendor = detect_network_vendor(
        dev.manufacturer_name, dev.device_type_model, dev.platform_name, dev.role_name, dev.name
    )
    return dev, src_ip, vendor, user, pw, en_pw


@router.post("/ping")
async def run_ping(
    req: PingRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    host = _sanitize(req.target)
    if req.source_device_id is not None:
        perms = getattr(request.state, "permissions", None)
        if perms is not None and "remote_ssh" not in perms:
            raise HTTPException(
                status_code=403,
                detail="Your account does not have permission ('remote_ssh') to run remote switch/router diagnostics.",
            )
        dev, src_ip, vendor, user, pw, en_pw = _resolve_remote_context(
            req.source_device_id,
            req.ssh_username,
            req.ssh_password,
            req.ssh_enable_password,
            db,
            settings,
        )
        try:
            return await remote_ping(
                source_name=dev.name,
                source_ip=src_ip,
                vendor=vendor,
                target=host,
                count=req.count,
                source_interface=req.source_interface,
                username=user,
                password=pw,
                enable_password=en_pw,
                port=settings.network_ssh_port,
                timeout=settings.network_ssh_timeout,
            )
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"SSH to {dev.name} ({src_ip}) failed: {exc}") from exc

    res = await _icmp_probe(host, count=req.count, timeout_sec=2)
    return {
        "target": host,
        "source": "pacer-server",
        **res,
    }


@router.post("/bulk-ping")
async def run_bulk_ping(req: BulkPingRequest, db: Session = Depends(get_db)) -> dict:
    started = time.perf_counter()
    if req.device_ids:
        devices = db.scalars(select(Device).where(Device.id.in_(req.device_ids)).order_by(Device.name)).all()
    else:
        devices = db.scalars(select(Device).where(Device.primary_ip4 != "").order_by(Device.name).limit(150)).all()

    sem = asyncio.Semaphore(24)

    async def probe_device(dev: Device) -> dict:
        raw_ip = (dev.primary_ip4 or "").split("/")[0].strip()
        if not raw_ip:
            return {
                "device_id": dev.id,
                "name": dev.name,
                "role_name": dev.role_name,
                "site_name": dev.site_name,
                "location_name": dev.location_name,
                "netbox_status": dev.status,
                "ip": "",
                "state": "no_ip",
                "reachable": None,
                "packet_loss_pct": None,
                "avg_rtt_ms": None,
                "drift": "missing_ip" if dev.status == "active" else "",
            }
        try:
            clean_ip = _sanitize(raw_ip)
        except HTTPException:
            return {
                "device_id": dev.id,
                "name": dev.name,
                "role_name": dev.role_name,
                "site_name": dev.site_name,
                "location_name": dev.location_name,
                "netbox_status": dev.status,
                "ip": raw_ip,
                "state": "invalid_ip",
                "reachable": False,
                "packet_loss_pct": 100.0,
                "avg_rtt_ms": None,
                "drift": "invalid_ip",
            }

        async with sem:
            res = await _icmp_probe(clean_ip, count=req.count, timeout_sec=req.timeout_sec)

        ok = bool(res["reachable"])
        drift = ""
        if dev.status == "active" and not ok:
            drift = "active_in_netbox_but_unreachable"
        elif dev.status in ("offline", "decommissioning", "planned") and ok:
            drift = "marked_offline_but_responding"

        return {
            "device_id": dev.id,
            "name": dev.name,
            "role_name": dev.role_name,
            "site_name": dev.site_name,
            "location_name": dev.location_name,
            "netbox_status": dev.status,
            "ip": clean_ip,
            "state": "online" if ok else "offline",
            "reachable": ok,
            "packet_loss_pct": res["packet_loss_pct"],
            "avg_rtt_ms": res["rtt_ms"]["avg"] if res["rtt_ms"] else None,
            "drift": drift,
        }

    results = await asyncio.gather(*(probe_device(d) for d in devices))
    online_cnt = sum(1 for r in results if r["state"] == "online")
    offline_cnt = sum(1 for r in results if r["state"] == "offline")
    no_ip_cnt = sum(1 for r in results if r["state"] == "no_ip")
    drift_cnt = sum(1 for r in results if r["drift"])
    rtts = [r["avg_rtt_ms"] for r in results if r["avg_rtt_ms"] is not None]

    return {
        "source": "pacer-server",
        "duration_ms": int((time.perf_counter() - started) * 1000),
        "summary": {
            "total": len(results),
            "online": online_cnt,
            "offline": offline_cnt,
            "no_ip": no_ip_cnt,
            "drift_count": drift_cnt,
            "overall_avg_rtt_ms": round(sum(rtts) / len(rtts), 2) if rtts else None,
        },
        "results": results,
    }


@router.post("/traceroute")
async def run_traceroute(
    req: TracerouteRequest,
    request: Request,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    host = _sanitize(req.target)
    if req.source_device_id is not None:
        perms = getattr(request.state, "permissions", None)
        if perms is not None and "remote_ssh" not in perms:
            raise HTTPException(
                status_code=403,
                detail="Your account does not have permission ('remote_ssh') to run remote switch/router diagnostics.",
            )
        dev, src_ip, vendor, user, pw, en_pw = _resolve_remote_context(
            req.source_device_id,
            req.ssh_username,
            req.ssh_password,
            req.ssh_enable_password,
            db,
            settings,
        )
        try:
            return await remote_traceroute(
                source_name=dev.name,
                source_ip=src_ip,
                vendor=vendor,
                target=host,
                max_hops=req.max_hops,
                source_interface=req.source_interface,
                username=user,
                password=pw,
                enable_password=en_pw,
                port=settings.network_ssh_port,
                timeout=settings.network_ssh_timeout,
            )
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"SSH to {dev.name} ({src_ip}) failed: {exc}") from exc

    proc = await asyncio.create_subprocess_exec(
        "traceroute",
        "-n",
        "-m",
        str(req.max_hops),
        "-w",
        "2",
        host,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout=35)
    except asyncio.TimeoutError:
        proc.kill()
        raise HTTPException(status_code=504, detail="Traceroute timed out.")
    text = out.decode(errors="replace") or err.decode(errors="replace")
    return {
        "target": host,
        "source": "pacer-server",
        "success": proc.returncode == 0,
        "raw_output": text,
    }
