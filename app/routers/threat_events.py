"""Threat Events API — cross-region movement detection events."""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import ThreatEvent
from ..schemas import ThreatEventRead, ThreatEventUpdate

router = APIRouter(prefix="/threat-events", tags=["threat_events"])


@router.get("", response_model=list[ThreatEventRead])
async def list_threat_events(
    camera_id: str | None = Query(default=None),
    event_status: str | None = Query(default=None, alias="status"),
    severity: str | None = Query(default=None),
    object_type: str | None = Query(default=None),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(ThreatEvent).order_by(ThreatEvent.timestamp.desc())
    if camera_id:
        stmt = stmt.where(ThreatEvent.camera_id == camera_id)
    if event_status:
        stmt = stmt.where(ThreatEvent.status == event_status)
    if severity:
        stmt = stmt.where(ThreatEvent.severity == severity)
    if object_type:
        stmt = stmt.where(ThreatEvent.object_type == object_type)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)


@router.get("/count")
async def count_threat_events(
    event_status: str | None = Query(default=None, alias="status"),
    db: AsyncSession = Depends(get_db),
):
    total = await db.scalar(select(func.count()).select_from(ThreatEvent)) or 0
    active = await db.scalar(
        select(func.count()).select_from(ThreatEvent).where(ThreatEvent.status.in_(["ACTIVE", "DETECTED", "NEW"]))
    ) or 0
    critical = await db.scalar(
        select(func.count()).select_from(ThreatEvent).where(ThreatEvent.severity == "CRITICAL")
    ) or 0
    high = await db.scalar(
        select(func.count()).select_from(ThreatEvent).where(ThreatEvent.severity == "HIGH")
    ) or 0

    if event_status:
        stmt = select(func.count()).select_from(ThreatEvent).where(ThreatEvent.status == event_status)
        count = await db.scalar(stmt) or 0
    else:
        count = total

    return {
        "count": count,
        "total": total,
        "active": active,
        "critical": critical,
        "high": high,
    }


@router.get("/{event_id}", response_model=ThreatEventRead)
async def get_threat_event(event_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(ThreatEvent, event_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Threat event not found")
    return item


@router.patch("/{event_id}", response_model=ThreatEventRead)
async def update_threat_event(
    event_id: str, payload: ThreatEventUpdate, db: AsyncSession = Depends(get_db)
):
    item = await db.get(ThreatEvent, event_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Threat event not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{event_id}/acknowledge", response_model=ThreatEventRead)
async def acknowledge_threat_event(event_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(ThreatEvent, event_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Threat event not found")
    item.status = "ACKNOWLEDGED"
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{event_id}/resolve", response_model=ThreatEventRead)
async def resolve_threat_event(event_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(ThreatEvent, event_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Threat event not found")
    item.status = "RESOLVED"
    await db.commit()
    await db.refresh(item)
    return item
