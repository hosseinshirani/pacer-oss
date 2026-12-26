from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import SavedView

router = APIRouter(prefix="/api/saved-views", tags=["saved-views"])


class SavedViewCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    comment: str = ""
    page: str = "devices"
    filters: dict = Field(default_factory=dict)


@router.get("")
def list_saved_views(
    page: str = Query(default="devices"),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = db.scalars(
        select(SavedView).where(SavedView.page == page).order_by(SavedView.created_at.desc())
    ).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "comment": r.comment,
            "page": r.page,
            "filters": r.filters or {},
        }
        for r in rows
    ]


@router.post("")
def create_saved_view(payload: SavedViewCreate, db: Session = Depends(get_db)) -> dict:
    row = SavedView(
        page=payload.page.strip() or "devices",
        name=payload.name.strip(),
        comment=payload.comment.strip(),
        filters=payload.filters or {},
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "id": row.id,
        "name": row.name,
        "comment": row.comment,
        "page": row.page,
        "filters": row.filters or {},
    }


@router.delete("/{view_id}")
def delete_saved_view(view_id: int, db: Session = Depends(get_db)) -> dict:
    row = db.get(SavedView, view_id)
    if not row:
        raise HTTPException(status_code=404, detail="Saved view not found.")
    db.delete(row)
    db.commit()
    return {"deleted": view_id}
