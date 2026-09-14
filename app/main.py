"""FastAPI application entrypoint — Frontier Eye."""
import logging
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from .config import settings
from .database import close_db, init_db
from .routers import camera, timetable
from .routers import cameras, alerts, incidents, infrastructure, detections, auth
from .routers import reports, analytics
from .routers import vehicles, threat_events, persons
from .schemas import HealthRead
from .vision import vision_worker

logger = logging.getLogger(__name__)

logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    try:
        from .seed import seed as run_seed
        await run_seed()
    except Exception as exc:
        logger.warning("Auto-seed failed (non-fatal): %s", exc)
    await vision_worker.start()

    # Auto-boot RTSP stream workers for all cameras that have a stream URL stored in DB
    try:
        from sqlalchemy import select as sa_select
        from .database import AsyncSessionLocal
        from .models import Camera
        from .stream_manager import stream_manager
        from .routers.cameras import _build_rtsp_url
        async with AsyncSessionLocal() as session:
            result = await session.scalars(sa_select(Camera))
            all_cams = list(result)
        booted = 0
        for cam in all_cams:
            if cam.id == "CAM-001":
                continue
            raw_url = (cam.stream_url or cam.rtsp_url or "").strip()
            if raw_url:
                eff_url = _build_rtsp_url(raw_url, cam.stream_username or "", cam.stream_password or "")
                stream_manager.reconnect(cam.id, eff_url)
                booted += 1
        if booted:
            logger.info("[startup] Booted RTSP stream workers for %d camera(s) from DB.", booted)
    except Exception as exc:
        logger.warning("[startup] RTSP auto-boot failed (non-fatal): %s", exc)

    yield
    await vision_worker.stop()
    await close_db()


app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    lifespan=lifespan,
    description="Frontier Eye REST API — cameras, alerts, incidents, detections, vehicles, threat events & streaming.",
)

# CORS
origins = settings.allowed_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

# Static files (alarm sound, snapshots)
_static_dir = os.path.join(os.path.dirname(__file__), "static")
os.makedirs(_static_dir, exist_ok=True)
os.makedirs(os.path.join(_static_dir, "snapshots"), exist_ok=True)
app.mount("/static", StaticFiles(directory=_static_dir), name="static")

# Routers
app.include_router(camera.router)
app.include_router(timetable.router)
app.include_router(auth.router)
app.include_router(cameras.router)
app.include_router(alerts.router)
app.include_router(incidents.router)
app.include_router(infrastructure.router)
app.include_router(detections.router)
app.include_router(reports.router)
app.include_router(analytics.router)
app.include_router(vehicles.router)
app.include_router(threat_events.router)
app.include_router(persons.router)


@app.get("/", tags=["system"])
async def root():
    return {
        "name": settings.app_name,
        "version": "2.0.0",
        "docs": "/docs",
        "stream": "/camera/video_feed",
        "alarm": "/static/alarm.wav",
        "routes": [
            "/auth/login", "/cameras", "/cameras/count",
            "/alerts", "/incidents", "/infrastructure",
            "/detections", "/timetables",
            "/vehicles/records", "/vehicles/anpr", "/vehicles/suspects",
            "/threat-events", "/persons/match",
            "/reports/detections.csv", "/reports/alerts.csv",
            "/reports/incidents.csv", "/reports/summary.txt", "/reports/stats",
            "/analytics/summary",
            "/camera/video_feed", "/camera/ws", "/camera/status", "/health",
            "/static/alarm.wav",
        ],
    }


@app.get("/health", response_model=HealthRead, tags=["system"])
async def health():
    """Lightweight health check."""
    db_ok = False
    try:
        from .database import AsyncSessionLocal
        async with AsyncSessionLocal() as session:
            from sqlalchemy import text
            await session.execute(text("SELECT 1"))
        db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "camera_available": vision_worker.camera_available,
        "vision_enabled": settings.enable_vision,
        "db_connected": db_ok,
        "model_loaded": vision_worker._model is not None,
    }
