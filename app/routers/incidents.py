"""Incident investigation API."""
import json
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import Incident
from ..schemas import IncidentCreate, IncidentRead, IncidentUpdate

router = APIRouter(prefix="/incidents", tags=["incidents"])


def _to_read(item: Incident) -> IncidentRead:
    """Convert DB model to schema, parsing JSON string fields."""
    data = {
        "id": item.id,
        "threat_type": item.threat_type,
        "severity": item.severity,
        "camera": item.camera,
        "camera_id": item.camera_id,
        "location": item.location,
        "sector": item.sector,
        "timestamp": item.timestamp,
        "tracking_id": item.tracking_id,
        "confidence": item.confidence,
        "status": item.status,
        "summary": item.summary,
        "snapshot": item.snapshot,
        "assigned_team": item.assigned_team,
        "operator_notes": [
            (f"{n.get('time', '')} - {n.get('author', 'Operator')}: {n.get('note', '')}" if isinstance(n, dict) else str(n))
            for n in (json.loads(item.operator_notes) if isinstance(item.operator_notes, str) else (item.operator_notes or []))
        ],
        "timeline": json.loads(item.timeline) if isinstance(item.timeline, str) else (item.timeline or []),
        "trajectory": json.loads(item.trajectory) if isinstance(item.trajectory, str) else (item.trajectory or []),
        "camera_health": json.loads(item.camera_health) if isinstance(item.camera_health, str) else (item.camera_health or {}),
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }
    return IncidentRead.model_validate(data)


@router.get("", response_model=list[IncidentRead])
async def list_incidents(
    inc_status: str | None = Query(default=None, alias="status"),
    severity: str | None = Query(default=None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Incident).order_by(Incident.created_at.desc())
    if inc_status:
        stmt = stmt.where(Incident.status == inc_status)
    if severity:
        stmt = stmt.where(Incident.severity == severity)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return [_to_read(i) for i in result]


@router.get("/{incident_id}", response_model=IncidentRead)
async def get_incident(incident_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(Incident, incident_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    return _to_read(item)


@router.post("", response_model=IncidentRead, status_code=status.HTTP_201_CREATED)
async def create_incident(payload: IncidentCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.get(Incident, payload.id)
    if existing:
        raise HTTPException(status_code=409, detail="Incident ID already exists")
    data = payload.model_dump()
    # Serialize list/dict fields to JSON strings for DB
    for field in ("operator_notes", "timeline", "trajectory"):
        data[field] = json.dumps(data[field])
    data["camera_health"] = json.dumps(data["camera_health"])
    item = Incident(**data)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return _to_read(item)


@router.patch("/{incident_id}", response_model=IncidentRead)
async def update_incident(incident_id: str, payload: IncidentUpdate, db: AsyncSession = Depends(get_db)):
    item = await db.get(Incident, incident_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Incident not found")
    update_data = payload.model_dump(exclude_unset=True)
    if "operator_notes" in update_data:
        update_data["operator_notes"] = json.dumps(update_data["operator_notes"])
    for key, value in update_data.items():
        setattr(item, key, value)
    await db.commit()
    await db.refresh(item)
    return _to_read(item)
