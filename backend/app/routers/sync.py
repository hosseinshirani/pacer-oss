from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.models import SyncLog
from app.schemas import NetBoxTestOut, SyncLogOut, SyncStatusOut
from app.services.netbox_client import NetBoxClient, NetBoxClientError
from app.services.netbox_sync import get_cached_counts, is_sync_running, run_netbox_sync

router = APIRouter(prefix="/api/sync", tags=["sync"])


def _serialize_log(log: SyncLog) -> SyncLogOut:
    return SyncLogOut(
        id=log.id,
        status=log.status,
        trigger_type=log.trigger_type,
        started_at=log.started_at,
        finished_at=log.finished_at,
        duration_ms=log.duration_ms,
        counts=log.counts or {},
        error_message=log.error_message or "",
        netbox_url=log.netbox_url or "",
    )


@router.get("/status", response_model=SyncStatusOut)
def sync_status(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SyncStatusOut:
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
        last_attempt=_serialize_log(last_attempt) if last_attempt else None,
        cached_counts=get_cached_counts(db),
    )


@router.get("/logs", response_model=list[SyncLogOut])
def sync_logs(
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
) -> list[SyncLogOut]:
    rows = db.scalars(select(SyncLog).order_by(desc(SyncLog.started_at)).limit(limit)).all()
    return [_serialize_log(r) for r in rows]


@router.get("/test", response_model=NetBoxTestOut)
async def test_netbox_connection(
    settings: Settings = Depends(get_settings),
) -> NetBoxTestOut:
    client = NetBoxClient(settings)
    try:
        info = await client.test_connection()
        return NetBoxTestOut(**info)
    except NetBoxClientError as exc:
        return NetBoxTestOut(
            reachable=False,
            netbox_url=settings.netbox_base_url,
            error=str(exc),
        )


@router.post("/run", response_model=SyncLogOut)
async def trigger_sync(
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SyncLogOut:
    if is_sync_running():
        raise HTTPException(status_code=409, detail="A NetBox sync is already running.")
    log = await run_netbox_sync(db=db, settings=settings, trigger_type="manual")
    return _serialize_log(log)
