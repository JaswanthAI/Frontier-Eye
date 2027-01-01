"""SQLAlchemy ORM models for Frontier Eye surveillance platform."""
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean, DateTime, Float, Integer, String, Text, Index
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# DetectionEvent
# ---------------------------------------------------------------------------

class DetectionEvent(Base):
    __tablename__ = "detection_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    camera_id: Mapped[str] = mapped_column(String(80), index=True)
    label: Mapped[str] = mapped_column(String(80), index=True)
    confidence: Mapped[float] = mapped_column(Float)
    track_id: Mapped[int | None] = mapped_column(Integer)
    anomaly_score: Mapped[float | None] = mapped_column(Float)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


# ---------------------------------------------------------------------------
# Camera
# ---------------------------------------------------------------------------

class Camera(Base):
    __tablename__ = "cameras"

    id: Mapped[str] = mapped_column(String(20), primary_key=True)  # e.g. "CAM-001"
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    sector: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="ONLINE")
    signal_quality: Mapped[int] = mapped_column(Integer, default=90)
    video_quality: Mapped[str] = mapped_column(String(30), default="1080p HD")
    fps: Mapped[int] = mapped_column(Integer, default=30)
    resolution: Mapped[str] = mapped_column(String(30), default="1920x1080")
    last_seen: Mapped[str] = mapped_column(String(50), default="")
    ai_processing: Mapped[bool] = mapped_column(Boolean, default=True)
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    threat_level: Mapped[str] = mapped_column(String(20), default="LOW")
    detected_people: Mapped[int] = mapped_column(Integer, default=0)
    detected_vehicles: Mapped[int] = mapped_column(Integer, default=0)
    thermal_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    night_vision: Mapped[bool] = mapped_column(Boolean, default=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    # Stream configuration
    rtsp_url: Mapped[str] = mapped_column(String(500), default="")
    stream_type: Mapped[str] = mapped_column(String(30), default="webcam")  # webcam|rtsp|mjpeg|webrtc|file
    stream_url: Mapped[str] = mapped_column(String(500), default="")
    stream_username: Mapped[str] = mapped_column(String(160), default="")
    stream_password: Mapped[str] = mapped_column(String(255), default="")  # stored hashed or empty
    camera_type: Mapped[str] = mapped_column(String(80), default="Fixed")  # Fixed|PTZ|Thermal|Fisheye
    # Border region configuration
    has_virtual_border: Mapped[bool] = mapped_column(Boolean, default=False)
    virtual_border_y: Mapped[float | None] = mapped_column(Float)  # legacy
    border_boundary_pct: Mapped[float] = mapped_column(Float, default=50.0)  # 0-100, default 50% = midpoint
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# Alert
# ---------------------------------------------------------------------------

class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (Index("ix_alerts_created_at", "created_at"), Index("ix_alerts_status_created", "status", "created_at"))

    id: Mapped[str] = mapped_column(String(30), primary_key=True)
    severity: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    alert_type: Mapped[str] = mapped_column(String(80), nullable=False)
    camera: Mapped[str] = mapped_column(String(20), nullable=False)
    camera_id: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    sector: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    timestamp: Mapped[str] = mapped_column(String(50), nullable=False)
    tracking_id: Mapped[str | None] = mapped_column(String(30))
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="ACTIVE", index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    snapshot_url: Mapped[str | None] = mapped_column(String(255))
    assigned_to: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# ThreatEvent (Cross-Region Movement)
# ---------------------------------------------------------------------------

class ThreatEvent(Base):
    __tablename__ = "threat_events"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)  # e.g. "THR-2026-001"
    camera_id: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    camera_name: Mapped[str] = mapped_column(String(160), nullable=False)
    event_type: Mapped[str] = mapped_column(String(80), nullable=False, default="Cross-Region Movement")
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="HIGH")
    object_type: Mapped[str] = mapped_column(String(30), nullable=False)  # person|vehicle|object
    tracking_id: Mapped[int | None] = mapped_column(Integer)
    previous_region: Mapped[str] = mapped_column(String(20), nullable=False)  # BORDER_A|BORDER_B
    current_region: Mapped[str] = mapped_column(String(20), nullable=False)
    direction: Mapped[str] = mapped_column(String(30), nullable=False)  # A->B or B->A
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    snapshot_path: Mapped[str] = mapped_column(String(500), default="")
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    sector: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="NEW")  # NEW|ACKNOWLEDGED|RESOLVED
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# VehicleRecord (Detected vehicles with ANPR data)
# ---------------------------------------------------------------------------

class VehicleRecord(Base):
    __tablename__ = "vehicle_records"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)  # e.g. "VEH-001"
    camera_id: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    camera_name: Mapped[str] = mapped_column(String(160), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    sector: Mapped[str] = mapped_column(String(100), nullable=False)
    tracking_id: Mapped[int | None] = mapped_column(Integer)
    plate_number: Mapped[str] = mapped_column(String(30), default="", index=True)
    plate_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    plate_low_confidence: Mapped[bool] = mapped_column(Boolean, default=False)
    vehicle_type: Mapped[str] = mapped_column(String(30), default="vehicle")  # car|truck|bus|motorcycle|vehicle
    vehicle_color: Mapped[str] = mapped_column(String(30), default="")
    snapshot_path: Mapped[str] = mapped_column(String(500), default="")
    plate_crop_path: Mapped[str] = mapped_column(String(500), default="")
    is_suspect: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    suspect_vehicle_id: Mapped[str | None] = mapped_column(String(40))  # FK to SuspectVehicle
    status: Mapped[str] = mapped_column(String(20), default="CLEAR")  # CLEAR|SUSPECT|UNKNOWN
    bbox: Mapped[str] = mapped_column(String(100), default="")  # JSON [x1,y1,x2,y2]
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# SuspectVehicle (Operator-managed suspect plate database)
# ---------------------------------------------------------------------------

class SuspectVehicle(Base):
    __tablename__ = "suspect_vehicles"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)  # e.g. "SUS-001"
    plate_number: Mapped[str] = mapped_column(String(30), nullable=False, index=True)
    vehicle_type: Mapped[str] = mapped_column(String(50), default="")
    vehicle_color: Mapped[str] = mapped_column(String(30), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    severity: Mapped[str] = mapped_column(String(20), nullable=False, default="HIGH")  # LOW|MEDIUM|HIGH|CRITICAL
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="ACTIVE")  # ACTIVE|RESOLVED|ARCHIVED
    last_seen_camera_id: Mapped[str | None] = mapped_column(String(20))
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    detection_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# Incident
# ---------------------------------------------------------------------------

class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (Index("ix_incidents_created_at", "created_at"),)

    id: Mapped[str] = mapped_column(String(30), primary_key=True)
    threat_type: Mapped[str] = mapped_column(String(80), nullable=False)
    severity: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    camera: Mapped[str] = mapped_column(String(20), nullable=False)
    camera_id: Mapped[str] = mapped_column(String(20), nullable=False)
    location: Mapped[str] = mapped_column(String(255), nullable=False)
    sector: Mapped[str] = mapped_column(String(100), nullable=False)
    timestamp: Mapped[str] = mapped_column(String(50), nullable=False)
    tracking_id: Mapped[str] = mapped_column(String(30), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="ACTIVE", index=True)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    snapshot: Mapped[str] = mapped_column(String(255), default="")
    assigned_team: Mapped[str] = mapped_column(String(100), nullable=False)
    operator_notes: Mapped[str] = mapped_column(Text, default="[]")
    timeline: Mapped[str] = mapped_column(Text, default="[]")
    trajectory: Mapped[str] = mapped_column(Text, default="[]")
    camera_health: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# InfrastructureIssue
# ---------------------------------------------------------------------------

class InfrastructureIssue(Base):
    __tablename__ = "infrastructure_issues"

    id: Mapped[str] = mapped_column(String(30), primary_key=True)
    camera: Mapped[str] = mapped_column(String(20), nullable=False)
    camera_id: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    sector: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    issue: Mapped[str] = mapped_column(String(255), nullable=False)
    severity: Mapped[str] = mapped_column(String(20), nullable=False)
    detected_at: Mapped[str] = mapped_column(String(50), nullable=False)
    duration: Mapped[str] = mapped_column(String(50), nullable=False)
    status: Mapped[str] = mapped_column(String(30), nullable=False, default="Active", index=True)
    impact: Mapped[str] = mapped_column(String(255), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# User
# ---------------------------------------------------------------------------

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    callsign: Mapped[str] = mapped_column(String(100), default="")
    role: Mapped[str] = mapped_column(String(80), default="Operator")
    clearance: Mapped[str] = mapped_column(String(80), default="LEVEL 1")
    station: Mapped[str] = mapped_column(String(160), default="")
    badge_number: Mapped[str] = mapped_column(String(40), default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


# ---------------------------------------------------------------------------
# Timetable
# ---------------------------------------------------------------------------
# Timetable
# ---------------------------------------------------------------------------

class Timetable(Base):
    __tablename__ = "timetables"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(160))
    starts_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    ends_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False)


class PersonRecord(Base):
    __tablename__ = "person_records"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    details: Mapped[str] = mapped_column(Text, default="")
    image_path: Mapped[str] = mapped_column(String(500), nullable=False)
    embedding: Mapped[str] = mapped_column(Text, nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class FaceObservation(Base):
    __tablename__ = "face_observations"
    id: Mapped[str] = mapped_column(String(40), primary_key=True)
    camera_id: Mapped[str] = mapped_column(String(20), index=True)
    image_path: Mapped[str] = mapped_column(String(500), nullable=False)
    embedding: Mapped[str] = mapped_column(Text, nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
