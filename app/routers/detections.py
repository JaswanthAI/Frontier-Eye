"""Detection events query API."""
from datetime import datetime
from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import DetectionEvent
from ..schemas import DetectionRead

router = APIRouter(prefix="/detections", tags=["detections"])


@router.get("", response_model=list[DetectionRead])
async def list_detections(
    camera_id: str | None = Query(default=None),
    label: str | None = Query(default=None),
    since: datetime | None = Query(default=None, description="ISO datetime — only events after this timestamp"),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=1000),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(DetectionEvent).order_by(DetectionEvent.captured_at.desc())
    if camera_id:
        stmt = stmt.where(DetectionEvent.camera_id == camera_id)
    if label:
        stmt = stmt.where(DetectionEvent.label.ilike(f"%{label}%"))
    if since:
        stmt = stmt.where(DetectionEvent.captured_at >= since)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)
