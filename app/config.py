"""Application settings loaded from environment variables."""
import os
from functools import lru_cache
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "Frontier Eye API"
    environment: str = "development"
    debug: bool = False
    database_url: str = "sqlite+aiosqlite:///./surveillance.db"
    allowed_origins: list[str] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://localhost:5173",
            "http://localhost:5174",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:5173",
            "http://127.0.0.1:5174",
        ]
    )
    # Camera settings
    camera_source: int = Field(default=0, description="OpenCV VideoCapture device index for Camera 1")
    camera_index: int = 0
    camera_width: int = 1280
    camera_height: int = 720
    camera_fps: int = 30
    jpeg_quality: int = Field(default=80, ge=30, le=100)
    frame_skip: int = Field(default=2, ge=1, le=10)
    # AI model settings
    detection_confidence: float = Field(default=0.35, ge=0.0, le=1.0)
    yolo_model: str = "yolo11s.pt"
    yolo_model_path: str = ""
    face_model: str = "buffalo_l"
    # ArcFace cosine scores below 0.60 produced large numbers of unrelated
    # historical observations. Keep the threshold high enough for a useful
    # person-of-interest result while preserving real registered matches.
    face_match_threshold: float = Field(default=0.60, ge=0.0, le=1.0)
    use_gpu: bool = True
    enable_vision: bool = True
    worker_queue_size: int = Field(default=2, ge=1, le=10)
    camera_open_timeout_ms: int = Field(default=5000, ge=100, le=30000)
    camera_read_timeout_ms: int = Field(default=2000, ge=100, le=10000)
    camera_stale_seconds: float = Field(default=3.0, ge=0.5, le=30)
    inference_fps: float = Field(default=10.0, ge=1, le=30)

    @field_validator("debug", mode="before")
    @classmethod
    def parse_debug(cls, value):
        # Some Windows launchers export DEBUG=release globally.
        return False if isinstance(value, str) and value.lower() == "release" else value
    # Alarm settings
    alarm_sound_path: str = "app/static/alarm.wav"
    alarm_cooldown_seconds: int = Field(default=10, ge=1, le=300)
    # Snapshot storage
    snapshot_dir: str = "app/static/snapshots"

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def parse_origins(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if value.startswith("["):
                import json
                try:
                    return json.loads(value)
                except Exception:
                    pass
            return [item.strip() for item in value.split(",") if item.strip()]
        return value

    @property
    def effective_camera_index(self) -> int:
        return self.camera_source


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
