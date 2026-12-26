from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.schemas import PathTraceOut
from app.services.path_trace import trace_path

router = APIRouter(prefix="/api/path-trace", tags=["path-trace"])


@router.get("", response_model=PathTraceOut)
def get_path_trace(
    source_device_id: int = Query(..., description="Starting device ID (e.g. CCTV, PC, or access switch)"),
    target_device_id: int | None = Query(
        default=None,
        description="Optional destination device ID. Leave empty to auto-trace upstream to the Core switch.",
    ),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> PathTraceOut:
    result = trace_path(
        db=db,
        settings=settings,
        source_device_id=source_device_id,
        target_device_id=target_device_id,
    )
    if result is None:
        raise HTTPException(status_code=404, detail=f"Source device {source_device_id} not found.")
    return result
