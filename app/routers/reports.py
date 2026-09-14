"""Report export API — generates real CSV/TXT reports from actual stored data."""
import csv
import io
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import DetectionEvent, Alert, Incident, Camera

router = APIRouter(prefix="/reports", tags=["reports"])


@router.get("/detections.csv")
async def export_detections_csv(
    camera_id: str | None = Query(default=None),
    since: datetime | None = Query(default=None, description="ISO datetime filter"),
    limit: int = Query(default=1000, ge=1, le=10000),
    db: AsyncSession = Depends(get_db),
):
    """Export detection events as CSV from real database records."""
    stmt = select(DetectionEvent).order_by(DetectionEvent.captured_at.desc())
    if camera_id:
        stmt = stmt.where(DetectionEvent.camera_id == camera_id)
    if since:
        stmt = stmt.where(DetectionEvent.captured_at >= since)
    result = await db.scalars(stmt.limit(limit))
    events = list(result)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "camera_id", "label", "confidence", "track_id", "anomaly_score", "captured_at"])
    for e in events:
        writer.writerow([
            e.id, e.camera_id, e.label,
            round(e.confidence, 4),
            e.track_id or "",
            round(e.anomaly_score, 4) if e.anomaly_score is not None else "",
            e.captured_at.isoformat() if e.captured_at else "",
        ])

    output.seek(0)
    filename = f"detections_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/alerts.csv")
async def export_alerts_csv(
    severity: str | None = Query(default=None),
    status: str | None = Query(default=None),
    limit: int = Query(default=1000, ge=1, le=10000),
    db: AsyncSession = Depends(get_db),
):
    """Export alerts as CSV from real database records."""
    stmt = select(Alert).order_by(Alert.created_at.desc())
    if severity:
        stmt = stmt.where(Alert.severity == severity.upper())
    if status:
        stmt = stmt.where(Alert.status == status.upper())
    result = await db.scalars(stmt.limit(limit))
    alerts = list(result)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "id", "severity", "alert_type", "camera_id", "location",
        "sector", "timestamp", "confidence", "status", "description",
        "assigned_to", "created_at",
    ])
    for a in alerts:
        writer.writerow([
            a.id, a.severity, a.alert_type, a.camera_id, a.location,
            a.sector, a.timestamp, round(a.confidence, 2), a.status,
            a.description, a.assigned_to or "", a.created_at.isoformat() if a.created_at else "",
        ])

    output.seek(0)
    filename = f"alerts_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/incidents.csv")
async def export_incidents_csv(
    severity: str | None = Query(default=None),
    limit: int = Query(default=500, ge=1, le=5000),
    db: AsyncSession = Depends(get_db),
):
    """Export incidents as CSV from real database records."""
    stmt = select(Incident).order_by(Incident.created_at.desc())
    if severity:
        stmt = stmt.where(Incident.severity == severity.upper())
    result = await db.scalars(stmt.limit(limit))
    incidents = list(result)

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "id", "threat_type", "severity", "camera_id", "location",
        "sector", "timestamp", "tracking_id", "confidence", "status",
        "assigned_team", "summary", "created_at",
    ])
    for inc in incidents:
        writer.writerow([
            inc.id, inc.threat_type, inc.severity, inc.camera_id,
            inc.location, inc.sector, inc.timestamp, inc.tracking_id,
            round(inc.confidence, 2), inc.status, inc.assigned_team,
            inc.summary[:200] if inc.summary else "",
            inc.created_at.isoformat() if inc.created_at else "",
        ])

    output.seek(0)
    filename = f"incidents_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/summary.txt")
async def export_summary_txt(db: AsyncSession = Depends(get_db)):
    """Export a plain-text operational summary from real database counts."""
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")

    detection_count = await db.scalar(select(func.count()).select_from(DetectionEvent)) or 0
    alert_count = await db.scalar(select(func.count()).select_from(Alert)) or 0
    active_alert_count = await db.scalar(
        select(func.count()).select_from(Alert).where(Alert.status == "ACTIVE")
    ) or 0
    incident_count = await db.scalar(select(func.count()).select_from(Incident)) or 0
    camera_count = await db.scalar(select(func.count()).select_from(Camera)) or 0
    online_camera_count = await db.scalar(
        select(func.count()).select_from(Camera).where(Camera.status == "ONLINE")
    ) or 0

    # Detection label breakdown
    label_rows = await db.execute(
        select(DetectionEvent.label, func.count().label("cnt"))
        .group_by(DetectionEvent.label)
        .order_by(func.count().desc())
        .limit(10)
    )
    label_breakdown = label_rows.fetchall()

    lines = [
        "=" * 60,
        "FRONTIER EYE — OPERATIONAL SUMMARY REPORT",
        f"Generated: {now_str}",
        "=" * 60,
        "",
        "CAMERA SYSTEM STATUS",
        f"  Total Cameras  : {camera_count}",
        f"  Online         : {online_camera_count}",
        f"  Offline        : {camera_count - online_camera_count}",
        "",
        "DETECTION EVENTS (Stored in Database)",
        f"  Total Events   : {detection_count}",
        "",
        "DETECTION BREAKDOWN BY LABEL",
    ]
    if label_breakdown:
        for label, cnt in label_breakdown:
            lines.append(f"  {label:<20}: {cnt}")
    else:
        lines.append("  No detection events recorded yet.")

    lines += [
        "",
        "ALERTS",
        f"  Total Alerts   : {alert_count}",
        f"  Active Alerts  : {active_alert_count}",
        "",
        "INCIDENTS",
        f"  Total Incidents: {incident_count}",
        "",
        "=" * 60,
        "NOTE: Only CAM-001 (local webcam) is active.",
        "CAM-002 through CAM-010 are OFFLINE — no source configured.",
        "=" * 60,
    ]

    content = "\n".join(lines) + "\n"
    filename = f"summary_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.txt"
    return StreamingResponse(
        iter([content]),
        media_type="text/plain",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/stats")
async def get_report_stats(db: AsyncSession = Depends(get_db)):
    """Return live counts for the reports dashboard — no mock data."""
    detection_count = await db.scalar(select(func.count()).select_from(DetectionEvent)) or 0
    alert_count = await db.scalar(select(func.count()).select_from(Alert)) or 0
    incident_count = await db.scalar(select(func.count()).select_from(Incident)) or 0
    camera_count = await db.scalar(select(func.count()).select_from(Camera)) or 0
    online_cameras = await db.scalar(
        select(func.count()).select_from(Camera).where(Camera.status == "ONLINE")
    ) or 0
    return {
        "detection_events": detection_count,
        "alerts": alert_count,
        "incidents": incident_count,
        "cameras": camera_count,
        "online_cameras": online_cameras,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
