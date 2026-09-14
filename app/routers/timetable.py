"""Timetable CRUD API."""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import Timetable
from ..schemas import TimetableCreate, TimetableRead, TimetableUpdate

router = APIRouter(prefix="/timetables", tags=["timetables"])


@router.post("", response_model=TimetableRead, status_code=status.HTTP_201_CREATED)
async def create_timetable(payload: TimetableCreate, db: AsyncSession = Depends(get_db)):
    item = Timetable(**payload.model_dump())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.get("", response_model=list[TimetableRead])
async def list_timetables(skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=500), db: AsyncSession = Depends(get_db)):
    result = await db.scalars(select(Timetable).order_by(Timetable.starts_at).offset(skip).limit(limit))
    return list(result)


@router.get("/{item_id}", response_model=TimetableRead)
async def get_timetable(item_id: int, db: AsyncSession = Depends(get_db)):
    item = await db.get(Timetable, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Timetable entry not found")
    return item


@router.patch("/{item_id}", response_model=TimetableRead)
async def update_timetable(item_id: int, payload: TimetableUpdate, db: AsyncSession = Depends(get_db)):
    item = await db.get(Timetable, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Timetable entry not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    if item.ends_at <= item.starts_at:
        raise HTTPException(status_code=422, detail="ends_at must be after starts_at")
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_timetable(item_id: int, db: AsyncSession = Depends(get_db)):
    item = await db.get(Timetable, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Timetable entry not found")
    await db.delete(item)
    await db.commit()
