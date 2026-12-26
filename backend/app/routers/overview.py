from collections import Counter

from fastapi import APIRouter, Depends
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import Device, SyncLog
from app.schemas import BreakdownItem, OverviewOut, SyncLogOut, SyncStatusOut
from app.services.netbox_sync import get_cached_counts, is_sync_running
from app.services.path_trace import is_switch_device

router = APIRouter(prefix="/api/overview", tags=["overview"])


def _build_sync_status(db: Session, settings: Settings) -> SyncStatusOut:
    last_attempt = db.scalar(select(SyncLog).order_by(desc(SyncLog.started_at)).limit(1))
    last_success = db.scalar(
        select(SyncLog)
        .where(SyncLog.status == "success")
        .order_by(desc(SyncLog.finished_at))
        .limit(1)
    )
    return SyncStatusOut(
        is_syncing=is_sync_running(),
        netbox_configured=bool(settings.netbox_base_url and settings.netbox_api_token.strip()),
        netbox_url=settings.netbox_base_url,
        last_success_at=last_success.finished_at if last_success else None,
        last_attempt=(
            SyncLogOut(
                id=last_attempt.id,
                status=last_attempt.status,
                trigger_type=last_attempt.trigger_type,
                started_at=last_attempt.started_at,
                finished_at=last_attempt.finished_at,
                duration_ms=last_attempt.duration_ms,
                counts=last_attempt.counts or {},
                error_message=last_attempt.error_message or "",
                netbox_url=last_attempt.netbox_url or "",
            )
            if last_attempt
            else None
        ),
        cached_counts=get_cached_counts(db),
    )


@router.get("", response_model=OverviewOut)
def get_overview(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> OverviewOut:
    counts = get_cached_counts(db)
    devices = db.scalars(select(Device).order_by(Device.name)).all()

    switch_count = sum(1 for d in devices if is_switch_device(d, settings))
    site_counter: Counter[str] = Counter()
    role_counter: Counter[tuple[str, str]] = Counter()
    status_counter: Counter[str] = Counter()

    for d in devices:
        site_counter[d.site_name or "Unassigned"] += 1
        role_counter[(d.role_name or "Unassigned", d.role_color or "64748b")] += 1
        status_counter[d.status or "unknown"] += 1

    kpis = {
        "devices": counts["devices"],
        "switches": switch_count,
        "interfaces": counts["interfaces"],
        "ip_addresses": counts["ip_addresses"],
        "vlans": counts["vlans"],
        "sites": counts["sites"],
        "cables": counts["cables"],
        "racks": counts["racks"],
    }

    sites_breakdown = [
        BreakdownItem(label=label, count=cnt)
        for label, cnt in site_counter.most_common(12)
    ]
    roles_breakdown = [
        BreakdownItem(label=label, count=cnt, color=color)
        for (label, color), cnt in role_counter.most_common(12)
    ]
    status_breakdown = [
        BreakdownItem(label=label, count=cnt)
        for label, cnt in status_counter.most_common()
    ]

    recent_devices = [
        {
            "id": d.id,
            "name": d.name,
            "role_name": d.role_name,
            "site_name": d.site_name,
            "primary_ip4": d.primary_ip4,
            "device_type_model": d.device_type_model,
            "status": d.status,
            "is_switch": is_switch_device(d, settings),
        }
        for d in devices[:10]
    ]

    return OverviewOut(
        kpis=kpis,
        sites_breakdown=sites_breakdown,
        roles_breakdown=roles_breakdown,
        status_breakdown=status_breakdown,
        sync_status=_build_sync_status(db, settings),
        recent_devices=recent_devices,
    )
