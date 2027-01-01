"""FastAPI application entrypoint — Frontier Eye."""
import logging
import os
import asyncio
import time
import socket
from urllib.parse import urlsplit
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


def _camera_port_reachable(url: str) -> bool:
    try:
        parsed = urlsplit(url)
        port = parsed.port or (554 if parsed.scheme in {"rtsp", "rtsps"} else 443 if parsed.scheme == "https" else 80)
        with socket.create_connection((parsed.hostname, port), timeout=0.5):
            return True
    except (OSError, ValueError, TypeError):
        return False


async def _monitor_configured_cameras(stop_event: asyncio.Event) -> None:
    """Start workers only for reachable sources; keep checking offline cameras."""
    from sqlalchemy import select as sa_select
    from .database import AsyncSessionLocal
    from .models import Camera
    from .stream_manager import stream_manager
    from .routers.cameras import _start_rtsp_worker
    while not stop_event.is_set():
        try:
            async with AsyncSessionLocal() as session:
                all_cams = list(await session.scalars(sa_select(Camera)))
            for cam in all_cams:
                if cam.id == "CAM-001" or stream_manager.is_connected(cam.id):
                    continue
                raw_url = (cam.stream_url or cam.rtsp_url or "").strip()
                if not raw_url:
                    continue
                if await asyncio.to_thread(_camera_port_reachable, raw_url):
                    _start_rtsp_worker(cam)
                else:
                    logger.debug("[camera-monitor] %s source is unreachable; worker remains idle", cam.id)
        except Exception as exc:
            logger.warning("[camera-monitor] Probe cycle failed: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=15.0)
        except asyncio.TimeoutError:
            pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await vision_worker.start()
    camera_monitor_stop = asyncio.Event()
    camera_monitor_task = asyncio.create_task(
        _monitor_configured_cameras(camera_monitor_stop), name="camera-connectivity-monitor"
    )

    yield
    camera_monitor_stop.set()
    camera_monitor_task.cancel()
    await asyncio.gather(camera_monitor_task, return_exceptions=True)
    from .stream_manager import stream_manager
    await asyncio.to_thread(stream_manager.stop_all)
    await vision_worker.stop()
    from .workers import ocr_jobs, face_jobs
    await asyncio.to_thread(ocr_jobs.stop)
    await asyncio.to_thread(face_jobs.stop)
    await close_db()


app = FastAPI(
    title=settings.app_name,
    version="2.0.0",
    lifespan=lifespan,
    description="Frontier Eye REST API — cameras, alerts, incidents, detections, vehicles, threat events & streaming.",
)


@app.middleware("http")
async def response_timing(request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    elapsed = (time.perf_counter() - start) * 1000
    response.headers["Server-Timing"] = f"app;dur={elapsed:.1f}"
    if elapsed > 500:
        logger.warning("Slow request %s %s %.1fms", request.method, request.url.path, elapsed)
    return response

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
