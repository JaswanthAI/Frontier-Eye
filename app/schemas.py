"""Pydantic schemas for request/response validation."""
import json
from datetime import datetime
from typing import Any
from pydantic import BaseModel, ConfigDict, Field, model_validator


# ---------------------------------------------------------------------------
# DetectionEvent
# ---------------------------------------------------------------------------

class DetectionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    camera_id: str
    label: str
    confidence: float
    track_id: int | None
    anomaly_score: float | None
    captured_at: datetime


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------

class HealthRead(BaseModel):
    status: str
    camera_available: bool
    vision_enabled: bool
    db_connected: bool = True
    model_loaded: bool = False


# ---------------------------------------------------------------------------
# Auth
# ---------------------------------------------------------------------------

class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserRead"


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    callsign: str
    role: str
    clearance: str
    station: str
    badge_number: str
    is_active: bool


# ---------------------------------------------------------------------------
# Camera
# ---------------------------------------------------------------------------

class BoundingBoxSchema(BaseModel):
    id: str
    type: str
    label: str
    trackingId: str
    confidence: float
    x: float
    y: float
    width: float
    height: float
    speed: str | None = None
    direction: str | None = None
    movementTrail: list[dict[str, float]] = []
    isCrossingBorder: bool = False


class CameraBase(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    location: str = ""
    sector: str = "Sector 1 - North Outpost"
    status: str = "OFFLINE"
    signal_quality: int = Field(default=90, ge=0, le=100)
    video_quality: str = "1080p HD"
    fps: int = Field(default=30, ge=0, le=120)
    resolution: str = "1920x1080"
    last_seen: str = ""
    ai_processing: bool = True
    is_pinned: bool = False
    threat_level: str = "LOW"
    detected_people: int = 0
    detected_vehicles: int = 0
    thermal_enabled: bool = False
    night_vision: bool = False
    latitude: float = 0.0
    longitude: float = 0.0
    rtsp_url: str = ""
    stream_type: str = "webcam"
    stream_url: str = ""
    stream_username: str = ""
    stream_password: str = ""
    camera_type: str = "Fixed"
    has_virtual_border: bool = False
    virtual_border_y: float | None = None
    border_boundary_pct: float = Field(default=50.0, ge=0.0, le=100.0)


class CameraCreate(CameraBase):
    id: str = Field(default="", max_length=20)


class CameraUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    location: str | None = None
    sector: str | None = None
    status: str | None = None
    signal_quality: int | None = None
    video_quality: str | None = None
    fps: int | None = Field(default=None, ge=0, le=120)
    resolution: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    ai_processing: bool | None = None
    is_pinned: bool | None = None
    threat_level: str | None = None
    detected_people: int | None = None
    detected_vehicles: int | None = None
    thermal_enabled: bool | None = None
    night_vision: bool | None = None
    rtsp_url: str | None = None
    stream_type: str | None = None
    stream_url: str | None = None
    stream_username: str | None = None
    stream_password: str | None = None
    camera_type: str | None = None
    has_virtual_border: bool | None = None
    virtual_border_y: float | None = None
    border_boundary_pct: float | None = None


class CameraRead(CameraBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    # Override stream fields to allow None from DB (legacy rows have NULL)
    stream_url: str = ""
    stream_username: str = ""
    stream_password: str = ""
    rtsp_url: str = ""
    last_seen: str = ""
    video_quality: str = "N/A"
    detections: list[BoundingBoxSchema] = []
    created_at: datetime
    updated_at: datetime
    connection_state: str = "offline"
    connection_error: str | None = None

    @model_validator(mode="before")
    @classmethod
    def coerce_none_strings(cls, data: Any) -> Any:
        """Coerce NULL DB values → empty string so Pydantic str validation passes."""
        if hasattr(data, "__dict__"):
            obj = dict(data.__dict__)
        else:
            obj = dict(data) if isinstance(data, dict) else {}
        for field in ("stream_url", "stream_username", "stream_password", "rtsp_url",
                      "last_seen", "video_quality", "stream_type", "camera_type",
                      "resolution", "name", "location", "sector", "status",
                      "threat_level"):
            if obj.get(field) is None:
                obj[field] = ""
        return obj


# ---------------------------------------------------------------------------
# Alert
# ---------------------------------------------------------------------------

class AlertBase(BaseModel):
    severity: str
    alert_type: str
    camera: str
    camera_id: str
    location: str
    sector: str
    timestamp: str
    tracking_id: str | None = None
    confidence: float = Field(ge=0.0, le=100.0)
    status: str = "ACTIVE"
    description: str
    snapshot_url: str | None = None
    assigned_to: str | None = None


class AlertCreate(AlertBase):
    id: str


class AlertUpdate(BaseModel):
    severity: str | None = None
    status: str | None = None
    assigned_to: str | None = None
    description: str | None = None


class AlertRead(AlertBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# ThreatEvent
# ---------------------------------------------------------------------------

class ThreatEventRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    camera_id: str
    camera_name: str
    event_type: str
    severity: str
    object_type: str
    tracking_id: int | None
    previous_region: str
    current_region: str
    direction: str
    confidence: float
    snapshot_path: str
    location: str
    sector: str
    status: str
    timestamp: datetime
    created_at: datetime
    updated_at: datetime


class ThreatEventUpdate(BaseModel):
    status: str | None = None


# ---------------------------------------------------------------------------
# VehicleRecord
# ---------------------------------------------------------------------------

class VehicleRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    camera_id: str
    camera_name: str
    location: str
    sector: str
    tracking_id: int | None
    plate_number: str
    plate_confidence: float
    plate_low_confidence: bool
    vehicle_type: str
    vehicle_color: str
    snapshot_path: str
    plate_crop_path: str
    is_suspect: bool
    suspect_vehicle_id: str | None
    status: str
    bbox: str
    detected_at: datetime
    created_at: datetime


# ---------------------------------------------------------------------------
# SuspectVehicle
# ---------------------------------------------------------------------------

class SuspectVehicleBase(BaseModel):
    plate_number: str = Field(min_length=1, max_length=30)
    vehicle_type: str = ""
    vehicle_color: str = ""
    description: str = ""
    notes: str = ""
    severity: str = "HIGH"
    status: str = "ACTIVE"


class SuspectVehicleCreate(SuspectVehicleBase):
    id: str


class SuspectVehicleUpdate(BaseModel):
    plate_number: str | None = None
    vehicle_type: str | None = None
    vehicle_color: str | None = None
    description: str | None = None
    notes: str | None = None
    severity: str | None = None
    status: str | None = None


class SuspectVehicleRead(SuspectVehicleBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    last_seen_camera_id: str | None
    last_seen_at: datetime | None
    detection_count: int
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Incident
# ---------------------------------------------------------------------------

class IncidentBase(BaseModel):
    threat_type: str
    severity: str
    camera: str
    camera_id: str
    location: str
    sector: str
    timestamp: str
    tracking_id: str
    confidence: float
    status: str = "ACTIVE"
    summary: str
    snapshot: str = ""
    assigned_team: str
    operator_notes: list[str] = []
    timeline: list[dict[str, Any]] = []
    trajectory: list[dict[str, Any]] = []
    camera_health: dict[str, Any] = {}


class IncidentCreate(IncidentBase):
    id: str


class IncidentUpdate(BaseModel):
    status: str | None = None
    summary: str | None = None
    assigned_team: str | None = None
    operator_notes: list[str] | None = None


class IncidentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    threat_type: str
    severity: str
    camera: str
    camera_id: str
    location: str
    sector: str
    timestamp: str
    tracking_id: str
    confidence: float
    status: str
    summary: str
    snapshot: str
    assigned_team: str
    operator_notes: list[str]
    timeline: list[dict[str, Any]]
    trajectory: list[dict[str, Any]]
    camera_health: dict[str, Any]
    created_at: datetime
    updated_at: datetime

    @model_validator(mode="before")
    @classmethod
    def parse_json_fields(cls, data: Any) -> Any:
        if hasattr(data, "__dict__"):
            obj = data.__dict__
        else:
            obj = dict(data) if not isinstance(data, dict) else data
            return obj
        for field in ("operator_notes", "timeline", "trajectory"):
            val = obj.get(field, "[]")
            if isinstance(val, str):
                try:
                    obj[field] = json.loads(val)
                except Exception:
                    obj[field] = []
        notes = obj.get("operator_notes", [])
        if isinstance(notes, list):
            clean_notes = []
            for n in notes:
                if isinstance(n, dict):
                    author = n.get("author", "Operator")
                    t = n.get("time", "")
                    msg = n.get("note", "")
                    clean_notes.append(f"{t} - {author}: {msg}" if t else f"{author}: {msg}")
                else:
                    clean_notes.append(str(n))
            obj["operator_notes"] = clean_notes
        for field in ("camera_health",):
            val = obj.get(field, "{}")
            if isinstance(val, str):
                try:
                    obj[field] = json.loads(val)
                except Exception:
                    obj[field] = {}
        return obj


# ---------------------------------------------------------------------------
# InfrastructureIssue
# ---------------------------------------------------------------------------

class InfrastructureIssueBase(BaseModel):
    camera: str
    camera_id: str
    sector: str
    issue: str
    severity: str
    detected_at: str
    duration: str
    status: str = "Active"
    impact: str


class InfrastructureIssueCreate(InfrastructureIssueBase):
    id: str


class InfrastructureIssueUpdate(BaseModel):
    issue: str | None = None
    severity: str | None = None
    status: str | None = None
    duration: str | None = None
    impact: str | None = None


class InfrastructureIssueRead(InfrastructureIssueBase):
    model_config = ConfigDict(from_attributes=True)
    id: str
    created_at: datetime
    updated_at: datetime


# ---------------------------------------------------------------------------
# Timetable
# ---------------------------------------------------------------------------

class TimetableBase(BaseModel):
    title: str
    description: str | None = None
    location: str | None = None
    starts_at: datetime
    ends_at: datetime
    is_active: bool = True


class TimetableCreate(TimetableBase):
    pass


class TimetableUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    location: str | None = None
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    is_active: bool | None = None


class TimetableRead(TimetableBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    created_at: datetime
    updated_at: datetime
