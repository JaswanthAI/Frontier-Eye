"""Analytics API — real-time aggregated data from the database."""
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import Alert, Camera, DetectionEvent, InfrastructureIssue, ThreatEvent, VehicleRecord

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary")
async def get_analytics_summary(db: AsyncSession = Depends(get_db)):
    """Returns all analytics chart data from real database records."""
    now = datetime.now(timezone.utc)

    # 1. Weekly detection trends (last 7 days)
    day_names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    weekly_trends = []

    for offset in range(6, -1, -1):
        day_start = (now - timedelta(days=offset)).replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)

        people_count = await db.scalar(
            select(func.count()).select_from(DetectionEvent)
            .where(DetectionEvent.captured_at >= day_start)
            .where(DetectionEvent.captured_at < day_end)
            .where(DetectionEvent.label.ilike("%person%"))
        ) or 0

        vehicle_count = await db.scalar(
            select(func.count()).select_from(DetectionEvent)
            .where(DetectionEvent.captured_at >= day_start)
            .where(DetectionEvent.captured_at < day_end)
            .where(
                DetectionEvent.label.ilike("%car%") |
                DetectionEvent.label.ilike("%truck%") |
                DetectionEvent.label.ilike("%vehicle%") |
                DetectionEvent.label.ilike("%bus%") |
                DetectionEvent.label.ilike("%motorcycle%")
            )
        ) or 0

        threats_count = await db.scalar(
            select(func.count()).select_from(Alert)
            .where(Alert.created_at >= day_start)
            .where(Alert.created_at < day_end)
            .where(Alert.severity.in_(["CRITICAL", "HIGH"]))
        ) or 0

        crossings_count = await db.scalar(
            select(func.count()).select_from(Alert)
            .where(Alert.created_at >= day_start)
            .where(Alert.created_at < day_end)
            .where(Alert.alert_type.ilike("%crossing%"))
        ) or 0

        # Cross-region events
        threat_events_count = await db.scalar(
            select(func.count()).select_from(ThreatEvent)
            .where(ThreatEvent.timestamp >= day_start)
            .where(ThreatEvent.timestamp < day_end)
        ) or 0

        weekly_trends.append({
            "day": day_names[day_start.weekday()],
            "date": day_start.strftime("%Y-%m-%d"),
            "people": people_count,
            "vehicles": vehicle_count,
            "threats": threats_count,
            "crossings": crossings_count,
            "threat_events": threat_events_count,
        })

    # 2. Threats by category
    alert_type_rows = await db.execute(
        select(Alert.alert_type, func.count().label("count"))
        .group_by(Alert.alert_type)
        .order_by(func.count().desc())
        .limit(8)
    )
    threats_by_category = []
    category_colors = [
        "#ef4444", "#f43f5e", "#f59e0b", "#3b82f6",
        "#a855f7", "#06b6d4", "#10b981", "#f97316"
    ]
    for i, (alert_type, count) in enumerate(alert_type_rows.fetchall()):
        threats_by_category.append({
            "name": alert_type,
            "count": count,
            "fill": category_colors[i % len(category_colors)],
        })

    if not threats_by_category:
        threats_by_category = [{"name": "No alerts recorded", "count": 0, "fill": "#334155"}]

    # 3. Detections by sector
    sector_rows = await db.execute(
        select(Alert.sector, func.count().label("detections"))
        .group_by(Alert.sector)
        .order_by(func.count().desc())
        .limit(10)
    )
    sector_distribution = []
    for sector, detections in sector_rows.fetchall():
        short_name = sector.split(" - ")[0] if " - " in sector else sector
        sector_distribution.append({
            "sector": short_name,
            "full_sector": sector,
            "detections": detections,
        })

    if not sector_distribution:
        sector_distribution = [{"sector": "No data", "full_sector": "No data", "detections": 0}]

    # 4. Alert severity breakdown
    severity_rows = await db.execute(
        select(Alert.severity, func.count().label("value"))
        .group_by(Alert.severity)
        .order_by(func.count().desc())
    )
    severity_color_map = {
        "CRITICAL": "#ef4444",
        "HIGH": "#f97316",
        "MEDIUM": "#f59e0b",
        "LOW": "#06b6d4",
    }
    severity_pie = []
    for severity, value in severity_rows.fetchall():
        severity_pie.append({
            "name": severity,
            "value": value,
            "color": severity_color_map.get(severity, "#64748b"),
        })

    if not severity_pie:
        severity_pie = [{"name": "No alerts", "value": 0, "color": "#334155"}]

    # 5. Infrastructure / uptime KPIs — all from DB, no hardcoded values
    total_cameras = await db.scalar(select(func.count()).select_from(Camera)) or 0
    online_cameras = await db.scalar(
        select(func.count()).select_from(Camera).where(Camera.status == "ONLINE")
    ) or 0
    active_issues = await db.scalar(
        select(func.count()).select_from(InfrastructureIssue)
        .where(InfrastructureIssue.status.in_(["Active", "Investigating"]))
    ) or 0
    total_alerts = await db.scalar(select(func.count()).select_from(Alert)) or 0
    active_alerts = await db.scalar(
        select(func.count()).select_from(Alert).where(Alert.status == "ACTIVE")
    ) or 0
    total_detections = await db.scalar(select(func.count()).select_from(DetectionEvent)) or 0
    total_vehicles = await db.scalar(select(func.count()).select_from(VehicleRecord)) or 0
    anpr_reads = await db.scalar(
        select(func.count()).select_from(VehicleRecord)
        .where(VehicleRecord.plate_number != "")
    ) or 0
    new_threat_events = await db.scalar(
        select(func.count()).select_from(ThreatEvent)
        .where(ThreatEvent.status == "NEW")
    ) or 0

    uptime_pct = round((online_cameras / total_cameras * 100), 1) if total_cameras > 0 else 0.0

    return {
        "generated_at": now.isoformat(),
        "weekly_trends": weekly_trends,
        "threats_by_category": threats_by_category,
        "sector_distribution": sector_distribution,
        "severity_pie": severity_pie,
        "kpis": {
            "total_cameras": total_cameras,
            "online_cameras": online_cameras,
            "offline_cameras": total_cameras - online_cameras,
            "active_issues": active_issues,
            "uptime_pct": uptime_pct,
            "total_alerts": total_alerts,
            "active_alerts": active_alerts,
            "total_detections": total_detections,
            "total_vehicles_detected": total_vehicles,
            "anpr_reads": anpr_reads,
            "active_threat_events": new_threat_events,
        },
    }
