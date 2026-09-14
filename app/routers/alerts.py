"""Alert CRUD API with acknowledge / resolve actions."""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import Alert
from ..schemas import AlertCreate, AlertRead, AlertUpdate

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("", response_model=list[AlertRead])
async def list_alerts(
    alert_status: str | None = Query(default=None, alias="status"),
    severity: str | None = Query(default=None),
    sector: str | None = Query(default=None),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Alert).order_by(Alert.created_at.desc())
    if alert_status:
        stmt = stmt.where(Alert.status == alert_status)
    if severity:
        stmt = stmt.where(Alert.severity == severity)
    if sector:
        stmt = stmt.where(Alert.sector.ilike(f"%{sector}%"))
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)


@router.get("/{alert_id}", response_model=AlertRead)
async def get_alert(alert_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(Alert, alert_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    return item


@router.post("", response_model=AlertRead, status_code=status.HTTP_201_CREATED)
async def create_alert(payload: AlertCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.get(Alert, payload.id)
    if existing:
        raise HTTPException(status_code=409, detail="Alert ID already exists")
    item = Alert(**payload.model_dump())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.patch("/{alert_id}", response_model=AlertRead)
async def update_alert(alert_id: str, payload: AlertUpdate, db: AsyncSession = Depends(get_db)):
    item = await db.get(Alert, alert_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{alert_id}/acknowledge", response_model=AlertRead)
async def acknowledge_alert(alert_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(Alert, alert_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    item.status = "ACKNOWLEDGED"
    await db.commit()
    await db.refresh(item)
    return item


@router.post("/{alert_id}/resolve", response_model=AlertRead)
async def resolve_alert(alert_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(Alert, alert_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    item.status = "RESOLVED"
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{alert_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_alert(alert_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(Alert, alert_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Alert not found")
    await db.delete(item)
    await db.commit()
