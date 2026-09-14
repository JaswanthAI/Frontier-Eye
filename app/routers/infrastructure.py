"""Infrastructure issues API."""
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import InfrastructureIssue
from ..schemas import InfrastructureIssueCreate, InfrastructureIssueRead, InfrastructureIssueUpdate

router = APIRouter(prefix="/infrastructure", tags=["infrastructure"])


@router.get("", response_model=list[InfrastructureIssueRead])
async def list_issues(
    issue_status: str | None = Query(default=None, alias="status"),
    severity: str | None = Query(default=None),
    camera_id: str | None = Query(default=None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(InfrastructureIssue).order_by(InfrastructureIssue.created_at.desc())
    if issue_status:
        stmt = stmt.where(InfrastructureIssue.status == issue_status)
    if severity:
        stmt = stmt.where(InfrastructureIssue.severity == severity)
    if camera_id:
        stmt = stmt.where(InfrastructureIssue.camera_id == camera_id)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)


@router.get("/{issue_id}", response_model=InfrastructureIssueRead)
async def get_issue(issue_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(InfrastructureIssue, issue_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Issue not found")
    return item


@router.post("", response_model=InfrastructureIssueRead, status_code=status.HTTP_201_CREATED)
async def create_issue(payload: InfrastructureIssueCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.get(InfrastructureIssue, payload.id)
    if existing:
        raise HTTPException(status_code=409, detail="Issue ID already exists")
    item = InfrastructureIssue(**payload.model_dump())
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.patch("/{issue_id}", response_model=InfrastructureIssueRead)
async def update_issue(issue_id: str, payload: InfrastructureIssueUpdate, db: AsyncSession = Depends(get_db)):
    item = await db.get(InfrastructureIssue, issue_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Issue not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/{issue_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_issue(issue_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(InfrastructureIssue, issue_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Issue not found")
    await db.delete(item)
    await db.commit()
