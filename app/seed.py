"""Database seeder  -  populates all tables with initial data.

Cameras: 10 cameras total.
  CAM-001: ACTIVE - Local laptop webcam (OpenCV device 0). ONLINE.
  CAM-002 through CAM-010: INACTIVE / OFFLINE  -  no real source configured.

Also seeds:
  - Users (admin, operator)
  - Realistic 7-day Alert history (CRITICAL, HIGH, MEDIUM, LOW across sectors)
  - Realistic 7-day DetectionEvent history (people, vehicles, crossings)
  - Incidents with full investigation timelines and trajectories
  - Infrastructure issues for monitoring
"""
import asyncio
import json
import logging
import os
import random
from datetime import datetime, timedelta, timezone

from .database import AsyncSessionLocal, init_db
from .models import Alert, Camera, DetectionEvent, Incident, InfrastructureIssue, User, ThreatEvent, VehicleRecord, SuspectVehicle

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger(__name__)


def _hash_password(plain: str) -> str:
    try:
        from passlib.context import CryptContext
        pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
        return pwd_context.hash(plain)
    except Exception:
        logger.warning("passlib not installed  -  storing plain text password (dev only)")
        return plain


# ---------------------------------------------------------------------------
# Cameras (10 total: 1 online local webcam, 9 border posts)
# ---------------------------------------------------------------------------

def _build_cameras() -> list[Camera]:
    cameras = [
        Camera(
            id="CAM-001",
            name="Camera 01 - Laptop Webcam",
            location="Command Center - Laptop",
            sector="Sector 1 - North Outpost",
            status="ONLINE",
            signal_quality=98,
            video_quality="720p HD",
            fps=30,
            resolution="1280x720",
            last_seen="Just now",
            ai_processing=True,
            is_pinned=True,
            threat_level="LOW",
            detected_people=1,
            detected_vehicles=0,
            thermal_enabled=False,
            night_vision=False,
            latitude=34.225,
            longitude=74.882,
            rtsp_url="webcam://device:0",
            stream_type="webcam",
            border_boundary_pct=50.0,
            has_virtual_border=True,
            virtual_border_y=50.0,
        ),
        Camera(
            id="CAM-004",
            name="RTSP Camera - WiFi IP Camera",
            location="Perimeter Gate - WiFi IP Cam",
            sector="Sector 2 - River Boundary",
            status="ONLINE",
            signal_quality=95,
            video_quality="720p HD",
            fps=30,
            resolution="1280x720",
            last_seen="Just now",
            ai_processing=True,
            is_pinned=True,
            threat_level="LOW",
            detected_people=0,
            detected_vehicles=0,
            thermal_enabled=False,
            night_vision=False,
            latitude=34.148,
            longitude=74.985,
            rtsp_url=os.getenv("SEED_CAM004_URL", ""),
            stream_url=os.getenv("SEED_CAM004_URL", ""),
            stream_type="rtsp",
            border_boundary_pct=50.0,
            has_virtual_border=True,
            virtual_border_y=50.0,
        ),
        Camera(
            id="CAM-013",
            name="Camera 13 - USB DroidCam",
            location="Checkpost Gate - Phone Cam",
            sector="Sector 3 - Valley Pass",
            status="ONLINE",
            signal_quality=95,
            video_quality="720p HD",
            fps=30,
            resolution="1280x720",
            last_seen="Just now",
            ai_processing=True,
            is_pinned=True,
            threat_level="LOW",
            detected_people=0,
            detected_vehicles=0,
            thermal_enabled=False,
            night_vision=False,
            latitude=34.125,
            longitude=74.832,
            rtsp_url=os.getenv("SEED_CAM013_URL", ""),
            stream_url=os.getenv("SEED_CAM013_URL", ""),
            stream_type="url",
            border_boundary_pct=50.0,
            has_virtual_border=True,
            virtual_border_y=50.0,
        ),
        Camera(
            id="CAM-015",
            name="Camera 15 - WiFi RTSP Camera",
            location="Eastern Sector Gate - WiFi RTSP",
            sector="Sector 4 - High Altitude Ridge",
            status="ONLINE",
            signal_quality=95,
            video_quality="720p HD",
            fps=30,
            resolution="1280x720",
            last_seen="Just now",
            ai_processing=True,
            is_pinned=True,
            threat_level="LOW",
            detected_people=0,
            detected_vehicles=0,
            thermal_enabled=False,
            night_vision=False,
            latitude=34.092,
            longitude=75.041,
            rtsp_url=os.getenv("SEED_CAM015_URL", ""),
            stream_url=os.getenv("SEED_CAM015_URL", ""),
            stream_type="rtsp",
            border_boundary_pct=50.0,
            has_virtual_border=True,
            virtual_border_y=50.0,
        ),
    ]
    sectors = [
        "Sector 2 - River Boundary",
        "Sector 3 - Valley Pass",
        "Sector 4 - High Altitude Ridge",
        "Sector 5 - Eastern Gate",
        "Sector 6 - Buffer Zone Alpha",
        "Sector 7 - Perimeter Fence",
        "Sector 8 - Southern Desert",
        "Sector 1 - North Outpost",
        "Sector 2 - River Boundary",
        "Sector 3 - Valley Pass",
    ]
    base_coords = [
        (34.195, 74.921), (34.148, 74.985), (34.092, 75.041),
        (34.031, 75.092), (33.985, 75.148), (33.912, 75.201),
        (33.845, 75.265), (34.200, 74.870), (34.180, 74.900),
        (34.160, 74.930),
    ]
    for i in (2, 3, 5, 6, 7, 8, 9, 10):
        idx = (i - 2) % len(sectors)
        cameras.append(Camera(
            id=f"CAM-{i:03d}",
            name=f"Surveillance Unit {i:03d}",
            location=f"{sectors[idx].split(' - ')[1]} Point {i}",
            sector=sectors[idx],
            status="OFFLINE",
            signal_quality=0,
            video_quality="N/A",
            fps=0,
            resolution="N/A",
            last_seen="No source configured",
            ai_processing=False,
            is_pinned=False,
            threat_level="LOW",
            detected_people=0,
            detected_vehicles=0,
            stream_type="rtsp",
            border_boundary_pct=50.0,
            thermal_enabled=False,
            night_vision=False,
            latitude=base_coords[idx][0],
            longitude=base_coords[idx][1],
            rtsp_url="",
            has_virtual_border=False,
            virtual_border_y=None,
        ))
    return cameras


def _build_users() -> list[User]:
    return [
        User(
            username="admin",
            hashed_password=_hash_password("admin123"),
            callsign="COMMANDER VANCE",
            role="Security Administrator",
            clearance="LEVEL 4 // TOP SECRET",
            station="CENTRAL BORDER SOC - HQ",
            badge_number="SOC-98214",
            is_active=True,
        ),
        User(
            username="operator",
            hashed_password=_hash_password("operator123"),
            callsign="OPERATOR DELTA",
            role="Surveillance Operator",
            clearance="LEVEL 2",
            station="SECTOR 1 WATCH POST",
            badge_number="SOC-77102",
            is_active=True,
        ),
    ]


# ---------------------------------------------------------------------------
# Historical Alerts (past 7 days)
# ---------------------------------------------------------------------------

def _build_alerts() -> list[Alert]:
    now = datetime.now(timezone.utc)
    alert_defs = [
        ("Unauthorized Border Crossing", "CRITICAL", "Sector 3 - Valley Pass", "CAM-003", 0.94, "Multiple thermal signatures traversing restricted buffer zone north of post."),
        ("Weapon Detected", "CRITICAL", "Sector 1 - North Outpost", "CAM-001", 0.91, "Long-barrel firearm pattern identified by tactical vision model."),
        ("Vehicle Breach", "HIGH", "Sector 5 - Eastern Gate", "CAM-005", 0.88, "Unregistered 4x4 pickup approaching outer security perimeter at 45 km/h."),
        ("Perimeter Intrusion", "HIGH", "Sector 7 - Perimeter Fence", "CAM-007", 0.86, "Cut wire sensor triggered coincident with visual detection of 2 subjects."),
        ("Suspicious Loitering", "MEDIUM", "Sector 2 - River Boundary", "CAM-002", 0.79, "Individual stationary in vegetation cover for >15 minutes."),
        ("Thermal Anomaly", "MEDIUM", "Sector 4 - High Altitude Ridge", "CAM-004", 0.83, "Elevated heat signature detected near ridgeline observation bunker."),
        ("Virtual Fence Tripped", "HIGH", "Sector 6 - Buffer Zone Alpha", "CAM-006", 0.92, "Virtual tripwire Line-B breached moving southwards."),
        ("Speed Violation", "LOW", "Sector 8 - Southern Desert", "CAM-008", 0.75, "Convoy vehicle exceeding sector speed envelope by 25 km/h."),
        ("Drone Sighting", "HIGH", "Sector 1 - North Outpost", "CAM-001", 0.87, "Low-altitude quadcopter silhouette tracked hovering near mast."),
        ("Camera Blocked", "LOW", "Sector 4 - High Altitude Ridge", "CAM-004", 0.96, "Optical occlusion detected on primary lens array."),
    ]

    alerts: list[Alert] = []
    alert_idx = 1
    # Distribute alerts over the past 7 days with unique, realistic chronological timestamps
    for day_offset in range(7):
        count = 6 if day_offset == 0 else random.randint(3, 5)
        for c in range(count):
            if day_offset == 0:
                # Today: spread across the past few hours
                minutes_ago = (count - c) * random.randint(10, 25) + random.randint(1, 5)
                alert_time = now - timedelta(minutes=minutes_ago, seconds=random.randint(0, 59))
            else:
                hours_ago = day_offset * 24 + c * random.randint(3, 5) + random.randint(1, 3)
                alert_time = now - timedelta(hours=hours_ago, minutes=random.randint(0, 59), seconds=random.randint(0, 59))

            tmpl = random.choice(alert_defs)
            status = "ACTIVE" if (day_offset == 0 and c < 2) else random.choice(["ACKNOWLEDGED", "INVESTIGATING", "RESOLVED"])
            alerts.append(Alert(
                id=f"ALT-{alert_idx:04d}",
                severity=tmpl[1],
                alert_type=tmpl[0],
                camera=tmpl[3],
                camera_id=tmpl[3],
                location=f"{tmpl[2]} Sector Marker",
                sector=tmpl[2],
                timestamp=alert_time.strftime("%Y-%m-%d %H:%M:%S UTC"),
                tracking_id=f"TRK-{random.randint(100, 999)}",
                confidence=tmpl[4],
                status=status,
                description=tmpl[5],
                snapshot_url=None,
                assigned_to="COMMANDER VANCE" if status != "ACTIVE" else None,
                created_at=alert_time,
                updated_at=alert_time,
            ))
            alert_idx += 1

    # Sort alerts so newest is first
    alerts.sort(key=lambda a: a.created_at, reverse=True)
    return alerts


# ---------------------------------------------------------------------------
# Historical Detection Events (past 7 days for trend charts)
# ---------------------------------------------------------------------------

def _build_detection_events() -> list[DetectionEvent]:
    now = datetime.now(timezone.utc)
    events: list[DetectionEvent] = []

    # Distribute people and vehicle detection counts realistically across 7 days
    daily_profiles = [
        # (people_range, vehicle_range)
        (35, 18),  # today
        (42, 22),  # yesterday
        (38, 19),  # 2 days ago
        (51, 27),  # 3 days ago
        (46, 20),  # 4 days ago
        (39, 15),  # 5 days ago
        (44, 21),  # 6 days ago
    ]

    for day_offset, (p_count, v_count) in enumerate(daily_profiles):
        day_start = (now - timedelta(days=day_offset)).replace(hour=0, minute=0, second=0)
        # Generate person detections
        for _ in range(p_count):
            t = day_start + timedelta(hours=random.randint(0, 23), minutes=random.randint(0, 59))
            events.append(DetectionEvent(
                camera_id=random.choice(["CAM-001", "CAM-002", "CAM-003", "CAM-005"]),
                label="person",
                confidence=round(random.uniform(0.72, 0.98), 3),
                track_id=random.randint(1, 150),
                anomaly_score=round(random.uniform(-0.15, 0.45), 3),
                captured_at=t,
            ))
        # Generate vehicle detections
        for _ in range(v_count):
            t = day_start + timedelta(hours=random.randint(0, 23), minutes=random.randint(0, 59))
            label = random.choice(["car", "truck", "motorcycle", "bus"])
            events.append(DetectionEvent(
                camera_id=random.choice(["CAM-001", "CAM-003", "CAM-005", "CAM-007"]),
                label=label,
                confidence=round(random.uniform(0.78, 0.97), 3),
                track_id=random.randint(1, 150),
                anomaly_score=round(random.uniform(-0.10, 0.35), 3),
                captured_at=t,
            ))

    return events


# ---------------------------------------------------------------------------
# Incidents
# ---------------------------------------------------------------------------

def _build_incidents() -> list[Incident]:
    now = datetime.now(timezone.utc)
    t1 = now - timedelta(hours=1, minutes=45)
    t2 = now - timedelta(days=1, hours=4, minutes=15)
    t3 = now - timedelta(days=2, hours=6, minutes=30)
    t4 = now - timedelta(hours=2, minutes=10)
    return [
        Incident(
            id="INC-2026-00421",
            threat_type="Unauthorized Border Crossing",
            severity="CRITICAL",
            camera="CAM-003",
            camera_id="CAM-003",
            location="Sector 7 - Perimeter Fence Point 9",
            sector="Sector 7 - Perimeter Fence",
            timestamp=t1.strftime("%Y-%m-%d %H:%M:%S UTC"),
            tracking_id="TRK-1042",
            confidence=0.968,
            status="ACTIVE",
            summary="High-speed deliberate breach of virtual border demarcation line by adult subject carrying tactical gear. Dark pickup vehicle (V-028) observed on standby 80m north.",
            snapshot="",
            assigned_team="Alpha Quick Reaction Team",
            operator_notes=json.dumps([
                {"author": "Vance", "time": (t1 + timedelta(minutes=3)).strftime("%H:%M UTC"), "note": "Drone reconnaissance airborne."},
                {"author": "Delta", "time": (t1 + timedelta(minutes=7)).strftime("%H:%M UTC"), "note": "Intercept team en route."}
            ]),
            timeline=json.dumps([
                {"time": (t1 - timedelta(minutes=2)).strftime("%H:%M UTC"), "stage": "Initial Optical Lock", "description": "Subject detected approaching outer perimeter buffer zone.", "actor": "AI Perimeter Engine", "badgeType": "info"},
                {"time": (t1 - timedelta(minutes=1)).strftime("%H:%M UTC"), "stage": "Entered Restricted Zone", "description": "Target crossed 100m restricted military buffer marker.", "actor": "AI Perimeter Engine", "badgeType": "warning"},
                {"time": t1.strftime("%H:%M UTC"), "stage": "Crossed Virtual Border Line", "description": "Virtual tripwire boundary violated at sector marker.", "actor": "Tripwire Analytics", "badgeType": "critical"},
            ]),
            trajectory=json.dumps([
                {"time": (t1 - timedelta(minutes=2)).strftime("%H:%M"), "zone": "Zone Alpha", "x": 35.2, "y": 72.1},
                {"time": (t1 - timedelta(minutes=1)).strftime("%H:%M"), "zone": "Zone Bravo", "x": 42.1, "y": 68.4},
                {"time": t1.strftime("%H:%M"), "zone": "Buffer Sector", "x": 48.5, "y": 59.2},
            ]),
            camera_health=json.dumps({"signal": 96, "status": "ONLINE", "fps": 30, "latency": "18ms", "packetLoss": "0.0%"}),
            created_at=t1,
            updated_at=t1,
        ),
        Incident(
            id="INC-2026-001",
            threat_type="Unauthorized Border Crossing",
            severity="CRITICAL",
            camera="CAM-003",
            camera_id="CAM-003",
            location="Sector 3 - Valley Pass Point 3",
            sector="Sector 3 - Valley Pass",
            timestamp=t4.strftime("%Y-%m-%d %H:%M:%S UTC"),
            tracking_id="TRK-8821",
            confidence=0.95,
            status="ACTIVE",
            summary="Armed subject breached primary fence Line-A. QRF unit Delta dispatched.",
            snapshot="",
            assigned_team="QRF Team Alpha",
            operator_notes=json.dumps([{"author": "Vance", "time": (t4 + timedelta(minutes=3)).strftime("%H:%M UTC"), "note": "Drone reconnaissance airborne."}]),
            timeline=json.dumps([
                {"time": (t4 - timedelta(minutes=3)).strftime("%H:%M UTC"), "stage": "Perimeter Breach", "description": "Perimeter breach detected.", "actor": "YOLO Engine", "badgeType": "warning"},
                {"time": t4.strftime("%H:%M UTC"), "stage": "Tripwire Violated", "description": "Subject crossed tripwire.", "actor": "Tripwire", "badgeType": "critical"}
            ]),
            trajectory=json.dumps([{"time": t4.strftime("%H:%M"), "zone": "Zone Charlie", "x": 42.1, "y": 68.4}]),
            camera_health=json.dumps({"signal": 94, "status": "ONLINE", "fps": 30, "latency": "22ms", "packetLoss": "0.0%"}),
            created_at=t4,
            updated_at=t4,
        ),
        Incident(
            id="INC-2026-002",
            threat_type="Vehicle Breach",
            severity="HIGH",
            camera="CAM-005",
            camera_id="CAM-005",
            location="Sector 5 - Eastern Gate",
            sector="Sector 5 - Eastern Gate",
            timestamp=t2.strftime("%Y-%m-%d %H:%M:%S UTC"),
            tracking_id="TRK-7412",
            confidence=0.89,
            status="CONTAINED",
            summary="Unidentified pickup truck attempted bypass through drainage channel. Vehicle intercepted.",
            snapshot="",
            assigned_team="Bravo Intercept Unit",
            operator_notes=json.dumps([{"author": "Delta", "time": t2.strftime("%H:%M UTC"), "note": "Driver detained for questioning."}]),
            timeline=json.dumps([{"time": t2.strftime("%H:%M UTC"), "stage": "Vehicle Motion", "description": "Vehicle stopped by patrol.", "actor": "Patrol Unit", "badgeType": "warning"}]),
            trajectory=json.dumps([]),
            camera_health=json.dumps({"signal": 91, "status": "ONLINE", "fps": 30, "latency": "25ms", "packetLoss": "0.1%"}),
            created_at=t2,
            updated_at=t2,
        ),
        Incident(
            id="INC-2026-003",
            threat_type="Weapon Detected",
            severity="CRITICAL",
            camera="CAM-001",
            camera_id="CAM-001",
            location="Sector 1 - North Outpost",
            sector="Sector 1 - North Outpost",
            timestamp=t3.strftime("%Y-%m-%d %H:%M:%S UTC"),
            tracking_id="TRK-5510",
            confidence=0.91,
            status="RESOLVED",
            summary="Tactical object detection flagged long rifle. Verified as authorized border patrol sweep.",
            snapshot="",
            assigned_team="Sector 1 Patrol",
            operator_notes=json.dumps([]),
            timeline=json.dumps([]),
            trajectory=json.dumps([]),
            camera_health=json.dumps({"signal": 99, "status": "ONLINE", "fps": 30, "latency": "15ms", "packetLoss": "0.0%"}),
            created_at=t3,
            updated_at=t3,
        ),
    ]


# ---------------------------------------------------------------------------
# Infrastructure Issues
# ---------------------------------------------------------------------------

def _build_infrastructure_issues() -> list[InfrastructureIssue]:
    now = datetime.now(timezone.utc)
    return [
        InfrastructureIssue(
            id="INF-001",
            camera="CAM-004",
            camera_id="CAM-004",
            sector="Sector 4 - High Altitude Ridge",
            issue="Optical Occlusion / Heavy Snow Frost on Lens",
            severity="HIGH",
            detected_at=(now - timedelta(hours=5)).strftime("%Y-%m-%d %H:%M UTC"),
            duration="5h 12m",
            status="Active",
            impact="Reduced visual range on northern ridgeline.",
            created_at=now - timedelta(hours=5),
            updated_at=now - timedelta(hours=5),
        ),
        InfrastructureIssue(
            id="INF-002",
            camera="CAM-007",
            camera_id="CAM-007",
            sector="Sector 7 - Perimeter Fence",
            issue="PTZ Servo Motor High Torque Warning",
            severity="MEDIUM",
            detected_at=(now - timedelta(days=1)).strftime("%Y-%m-%d %H:%M UTC"),
            duration="26h 40m",
            status="Investigating",
            impact="Pan rotation speed constrained to 40%.",
            created_at=now - timedelta(days=1),
            updated_at=now - timedelta(days=1),
        ),
        InfrastructureIssue(
            id="INF-003",
            camera="CAM-009",
            camera_id="CAM-009",
            sector="Sector 2 - River Boundary",
            issue="High Latency Packet Loss (>15%)",
            severity="LOW",
            detected_at=(now - timedelta(days=2)).strftime("%Y-%m-%d %H:%M UTC"),
            duration="48h",
            status="Active",
            impact="Intermittent frame jitter during weather front.",
            created_at=now - timedelta(days=2),
            updated_at=now - timedelta(days=2),
        ),
    ]


# ---------------------------------------------------------------------------
# Main Seeder Function
# ---------------------------------------------------------------------------


# ---------------------------------------------------------------------------
# Suspect Vehicles
# ---------------------------------------------------------------------------

def _build_suspect_vehicles():
    return [
        SuspectVehicle(
            id="SUS-001",
            plate_number="TN01AB1234",
            vehicle_type="SUV",
            vehicle_color="Black",
            description="Suspect vehicle linked to border crossing incident",
            notes="Seen near Sector 5 eastern gate. Flagged by intelligence.",
            severity="HIGH",
            status="ACTIVE",
        ),
        SuspectVehicle(
            id="SUS-002",
            plate_number="MH12CD5678",
            vehicle_type="Truck",
            vehicle_color="White",
            description="Commercial truck with possible contraband",
            notes="Multiple sightings. Driver under surveillance.",
            severity="CRITICAL",
            status="ACTIVE",
        ),
        SuspectVehicle(
            id="SUS-003",
            plate_number="KA09XY9999",
            vehicle_type="Motorcycle",
            vehicle_color="Red",
            description="Known courier for suspect network",
            notes="Evaded checkpoint on 2026-09-01",
            severity="MEDIUM",
            status="ACTIVE",
        ),
    ]


def _build_vehicle_records() -> list[VehicleRecord]:
    now = datetime.now(timezone.utc)
    records = [
        VehicleRecord(
            id="VEH-001",
            camera_id="CAM-001",
            camera_name="Camera 01 - Laptop Webcam",
            location="Command Center - Laptop",
            sector="Sector 1 - North Outpost",
            tracking_id=101,
            plate_number="DL01AB1234",
            plate_confidence=0.94,
            plate_low_confidence=False,
            vehicle_type="SUV",
            vehicle_color="Black",
            is_suspect=True,
            suspect_vehicle_id="SUS-001",
            status="SUSPECT",
            bbox="[120, 240, 480, 520]",
            detected_at=now - timedelta(minutes=14),
            created_at=now - timedelta(minutes=14),
        ),
        VehicleRecord(
            id="VEH-002",
            camera_id="CAM-002",
            camera_name="Camera 02 - River Crossing North",
            location="River Boundary Point 7",
            sector="Sector 2 - River Boundary",
            tracking_id=102,
            plate_number="MH12CD5678",
            plate_confidence=0.91,
            plate_low_confidence=False,
            vehicle_type="Truck",
            vehicle_color="White",
            is_suspect=True,
            suspect_vehicle_id="SUS-002",
            status="SUSPECT",
            bbox="[80, 190, 510, 580]",
            detected_at=now - timedelta(minutes=48),
            created_at=now - timedelta(minutes=48),
        ),
        VehicleRecord(
            id="VEH-003",
            camera_id="CAM-003",
            camera_name="Camera 03 - Mountain Ridge East",
            location="Valley Pass Point 4",
            sector="Sector 3 - Mountain Ridge",
            tracking_id=103,
            plate_number="KA05MN4321",
            plate_confidence=0.88,
            plate_low_confidence=False,
            vehicle_type="Car",
            vehicle_color="Silver",
            is_suspect=False,
            status="CLEAR",
            bbox="[150, 260, 420, 490]",
            detected_at=now - timedelta(hours=2, minutes=15),
            created_at=now - timedelta(hours=2, minutes=15),
        ),
        VehicleRecord(
            id="VEH-004",
            camera_id="CAM-005",
            camera_name="Camera 05 - Eastern Gate Complex",
            location="Eastern Gate Point 3",
            sector="Sector 5 - Eastern Gate",
            tracking_id=104,
            plate_number="HR26DQ1100",
            plate_confidence=0.96,
            plate_low_confidence=False,
            vehicle_type="Van",
            vehicle_color="Blue",
            is_suspect=False,
            status="CLEAR",
            bbox="[110, 210, 460, 500]",
            detected_at=now - timedelta(hours=3, minutes=30),
            created_at=now - timedelta(hours=3, minutes=30),
        ),
        VehicleRecord(
            id="VEH-005",
            camera_id="CAM-004",
            camera_name="Camera 04 - Desert Perimeter West",
            location="Buffer Zone Point 2",
            sector="Sector 4 - Desert Perimeter",
            tracking_id=105,
            plate_number="KA09XY9999",
            plate_confidence=0.89,
            plate_low_confidence=False,
            vehicle_type="Motorcycle",
            vehicle_color="Red",
            is_suspect=True,
            suspect_vehicle_id="SUS-003",
            status="SUSPECT",
            bbox="[220, 310, 390, 530]",
            detected_at=now - timedelta(hours=5, minutes=10),
            created_at=now - timedelta(hours=5, minutes=10),
        ),
        VehicleRecord(
            id="VEH-006",
            camera_id="CAM-006",
            camera_name="Camera 06 - High Altitude Post",
            location="Buffer Zone Alpha Point 8",
            sector="Sector 6 - Buffer Zone Alpha",
            tracking_id=106,
            plate_number="UP16BF8844",
            plate_confidence=0.87,
            plate_low_confidence=False,
            vehicle_type="Bus",
            vehicle_color="Yellow",
            is_suspect=False,
            status="CLEAR",
            bbox="[95, 170, 540, 600]",
            detected_at=now - timedelta(hours=7, minutes=25),
            created_at=now - timedelta(hours=7, minutes=25),
        ),
    ]
    return records


async def seed(force: bool = False) -> None:
    logger.info("Initialising database schema ...")
    await init_db()

    async with AsyncSessionLocal() as session:
        from sqlalchemy import select, func, delete

        if force:
            logger.info("Force re-seed: clearing existing alerts, incidents, infrastructure issues, and events...")
            await session.execute(delete(Alert))
            await session.execute(delete(Incident))
            await session.execute(delete(InfrastructureIssue))
            await session.execute(delete(DetectionEvent))
            await session.commit()

        # --- Users ---
        existing_user = await session.scalars(select(User).limit(1))
        if existing_user.first() is None:
            logger.info("Seeding users ...")
            users = _build_users()
            session.add_all(users)
            await session.commit()
            logger.info("  â†’ %d users inserted.", len(users))

        # --- Cameras (10 total) ---
        cam_count = await session.scalar(select(func.count()).select_from(Camera))
        if cam_count == 0:
            logger.info("Seeding 10 cameras ...")
            cameras = _build_cameras()
            session.add_all(cameras)
            await session.commit()
            logger.info("  â†’ %d cameras inserted.", len(cameras))

        # --- Alerts (past 7 days) ---
        alert_count = await session.scalar(select(func.count()).select_from(Alert))
        if alert_count == 0 or force:
            logger.info("Seeding realistic 7-day Alert history ...")
            alerts = _build_alerts()
            session.add_all(alerts)
            await session.commit()
            logger.info("  â†’ %d alerts inserted.", len(alerts))

        # --- Detection Events (past 7 days) ---
        det_count = await session.scalar(select(func.count()).select_from(DetectionEvent))
        if det_count == 0 or force:
            logger.info("Seeding realistic 7-day DetectionEvents ...")
            events = _build_detection_events()
            session.add_all(events)
            await session.commit()
            logger.info("  â†’ %d detection events inserted.", len(events))

        # --- Incidents ---
        inc_count = await session.scalar(select(func.count()).select_from(Incident))
        if inc_count == 0 or force:
            logger.info("Seeding incidents ...")
            incidents = _build_incidents()
            session.add_all(incidents)
            await session.commit()
            logger.info("  â†’ %d incidents inserted.", len(incidents))

        # --- Infrastructure Issues ---
        inf_count = await session.scalar(select(func.count()).select_from(InfrastructureIssue))
        if inf_count == 0 or force:
            logger.info("Seeding infrastructure issues ...")
            issues = _build_infrastructure_issues()
            session.add_all(issues)
            await session.commit()
            logger.info("  â†’ %d infrastructure issues inserted.", len(issues))


        # --- Suspect Vehicles ---
        sus_count = await session.scalar(select(func.count()).select_from(SuspectVehicle))
        if sus_count == 0 or force:
            logger.info("Seeding suspect vehicles ...")
            suspects = _build_suspect_vehicles()
            session.add_all(suspects)
            await session.commit()
            logger.info("  + %d suspect vehicles inserted.", len(suspects))

        # --- Vehicle Detection Records ---
        veh_count = await session.scalar(select(func.count()).select_from(VehicleRecord))
        if veh_count == 0 or force:
            logger.info("Seeding vehicle detection records ...")
            vehicles = _build_vehicle_records()
            session.add_all(vehicles)
            await session.commit()
            logger.info("  + %d vehicle records inserted.", len(vehicles))


    logger.info("[OK] Database seeding complete.")


if __name__ == "__main__":
    asyncio.run(seed())

