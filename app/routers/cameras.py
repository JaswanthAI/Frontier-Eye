"""Camera CRUD API with stream management."""
import logging
import urllib.parse
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from ..database import get_db
from ..models import Camera
from ..schemas import CameraCreate, CameraRead, CameraUpdate
from ..vision import vision_worker
from ..stream_manager import stream_manager

logger = logging.getLogger("app.cameras")

router = APIRouter(prefix="/cameras", tags=["cameras"])


def _build_rtsp_url(stream_url: str, username: str, password: str) -> str:
    """
    Embed credentials into an RTSP/HTTP URL if provided and not already present.
    e.g. rtsp://192.168.1.100:554/stream + admin/pass
         -> rtsp://admin:pass@192.168.1.100:554/stream
    Returns the original URL unchanged if no credentials supplied.
    """
    url = (stream_url or "").strip()
    if not url:
        return url
    user = (username or "").strip()
    pwd = (password or "").strip()
    if not user:
        return url
    try:
        parsed = urllib.parse.urlparse(url)
        # Skip if already has credentials
        if parsed.username:
            return url
        netloc = f"{urllib.parse.quote(user, safe='')}:{urllib.parse.quote(pwd, safe='')}@{parsed.hostname}"
        if parsed.port:
            netloc += f":{parsed.port}"
        effective = parsed._replace(netloc=netloc).geturl()
        logger.debug("[cameras] Embedded credentials into stream URL for worker")
        return effective
    except Exception:
        return url


def _start_rtsp_worker(cam: Camera) -> None:
    """Start or reconnect stream_manager worker for a remote camera."""
    if cam.id == "CAM-001":
        return
    raw_url = (cam.stream_url or cam.rtsp_url or "").strip()
    if not raw_url:
        return
    effective_url = _build_rtsp_url(raw_url, cam.stream_username or "", cam.stream_password or "")
    stream_manager.reconnect(cam.id, effective_url)
    logger.info("[cameras] Started RTSP worker for %s -> %s", cam.id, raw_url)


def _enrich_camera(cam: Camera, vision_worker) -> Camera:
    """Attach live vision data or remote stream status."""
    if cam.id == "CAM-001":
        cam.detected_people = vision_worker.person_count
        cam.detected_vehicles = vision_worker.vehicle_count
        cam.detections = vision_worker.active_bounding_boxes  # type: ignore[attr-defined]
        cam.status = "ONLINE" if vision_worker.camera_available else "OFFLINE"
    else:
        cam.detections = []  # type: ignore[attr-defined]
        if stream_manager.is_connected(cam.id):
            cam.status = "ONLINE"
        else:
            cam.status = "OFFLINE"
    return cam


@router.get("/count")
async def get_camera_count(db: AsyncSession = Depends(get_db)):
    """Return total camera count from the database."""
    count = await db.scalar(select(func.count()).select_from(Camera)) or 0
    online = await db.scalar(
        select(func.count()).select_from(Camera).where(Camera.status == "ONLINE")
    ) or 0
    offline = count - online
    return {"total": count, "online": online, "offline": offline}


@router.get("", response_model=list[CameraRead])
async def list_cameras(
    sector: str | None = Query(default=None),
    cam_status: str | None = Query(default=None, alias="status"),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Camera).order_by(Camera.id)
    if sector:
        stmt = stmt.where(Camera.sector.ilike(f"%{sector}%"))
    if cam_status:
        stmt = stmt.where(Camera.status == cam_status)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    cameras = list(result)
    for cam in cameras:
        _enrich_camera(cam, vision_worker)
    return cameras




async def _get_camera_item(db: AsyncSession, camera_id: str) -> Camera | None:
    item = await db.get(Camera, camera_id)
    if item is not None:
        return item
    if camera_id in ("11", "CAM 11", "CAM-011", "CAM011"):
        for alt_id in ("11", "CAM 11", "CAM-011", "CAM011"):
            if alt_id != camera_id:
                alt_item = await db.get(Camera, alt_id)
                if alt_item is not None:
                    return alt_item
    return None

@router.get("/{camera_id}/stream")
async def camera_stream(camera_id: str, db: AsyncSession = Depends(get_db)):
    """
    Unified MJPEG streaming endpoint for any camera (CAM-001 local laptop camera or remote RTSP).
    Consumable directly by browser <img> elements.
    """
    import asyncio
    boundary = b"--frame\r\nContent-Type: image/jpeg\r\n\r\n"
    end = b"\r\n"

    # 1. CAM-001: stream from vision worker
    if camera_id == "CAM-001":
        async def laptop_generator():
            last_jpeg = None
            while True:
                jpeg = vision_worker._jpeg
                if jpeg is not None and jpeg is not last_jpeg:
                    last_jpeg = jpeg
                    yield boundary + jpeg + end
                await asyncio.sleep(0.033)

        return StreamingResponse(
            laptop_generator(),
            media_type="multipart/x-mixed-replace; boundary=frame",
            headers={
                "Cache-Control": "no-store, no-cache, must-revalidate",
                "Pragma": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    # 2. Remote camera (RTSP / URL)
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")

    target_url = (item.stream_url or item.rtsp_url or "").strip()

    async def remote_generator():
        last_jpeg = None
        while True:
            jpeg = stream_manager.get_jpeg(item.id, target_url)
            if jpeg is not None and jpeg is not last_jpeg:
                last_jpeg = jpeg
                yield boundary + jpeg + end
            await asyncio.sleep(0.033)

    return StreamingResponse(
        remote_generator(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate",
            "Pragma": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )

@router.get("/{camera_id}", response_model=CameraRead)
async def get_camera(camera_id: str, db: AsyncSession = Depends(get_db)):
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    _enrich_camera(item, vision_worker)
    return item


@router.get("/{camera_id}/health")
async def get_camera_health(camera_id: str, db: AsyncSession = Depends(get_db)):
    """Real-time camera health metrics."""
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")

    # For CAM-001 (active webcam), pull from vision worker
    if camera_id == "CAM-001":
        available = vision_worker.camera_available
        is_dark = getattr(vision_worker, "_is_dark_frame", False)
        status_label = "SHUTTER CLOSED / DARK" if is_dark else ("ONLINE" if available else "OFFLINE")
        latency_val = f"{getattr(vision_worker, '_inference_latency_ms', 0.0):.1f} ms" if available else "N/A"
        return {
            "camera_id": camera_id,
            "status": status_label,
            "stream_active": available and not is_dark,
            "fps": vision_worker.metadata.get("fps", item.fps) if available else 0,
            "signal_quality": 98 if available else 0,
            "resolution": item.resolution,
            "latency_ms": latency_val,
            "error": vision_worker.last_error,
            "model_loaded": vision_worker._model is not None,
            "person_count": vision_worker.person_count if available else 0,
            "vehicle_count": vision_worker.vehicle_count if available else 0,
            "active_model": getattr(vision_worker, "_active_model_tag", vision_worker._active_model_name),
            "mean_brightness": round(getattr(vision_worker, "_smoothed_brightness", 50.0), 1),
        }
    else:
        is_conn = stream_manager.is_connected(item.id)
        return {
            "camera_id": camera_id,
            "status": "ONLINE" if is_conn else "OFFLINE",
            "stream_active": is_conn,
            "fps": item.fps if is_conn else 0,
            "signal_quality": item.signal_quality if is_conn else 0,
            "resolution": item.resolution,
            "latency_ms": "N/A",
            "error": None if is_conn else "RTSP source unreachable (Socket connection timeout)",
            "model_loaded": False,
            "person_count": 0,
            "vehicle_count": 0,
            "rtsp_url": item.rtsp_url or item.stream_url,
        }


@router.post("", response_model=CameraRead, status_code=status.HTTP_201_CREATED)
async def create_camera(payload: CameraCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.get(Camera, payload.id)
    if existing:
        # Upsert: update existing camera attributes with new payload
        data = payload.model_dump(exclude_unset=True)
        for key, value in data.items():
            setattr(existing, key, value)
        await db.commit()
        await db.refresh(existing)
        _start_rtsp_worker(existing)
        existing.detections = []  # type: ignore[attr-defined]
        return existing

    data = payload.model_dump()
    item = Camera(**data)
    # Sync rtsp_url <-> stream_url so both fields are consistent
    if item.stream_url and not item.rtsp_url:
        item.rtsp_url = item.stream_url
    elif item.rtsp_url and not item.stream_url:
        item.stream_url = item.rtsp_url
    db.add(item)
    await db.commit()
    await db.refresh(item)
    _start_rtsp_worker(item)
    item.detections = []  # type: ignore[attr-defined]
    return item


@router.patch("/{camera_id}", response_model=CameraRead)
async def update_camera(camera_id: str, payload: CameraUpdate, db: AsyncSession = Depends(get_db)):
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        setattr(item, key, value)
    # Keep rtsp_url and stream_url in sync
    if item.stream_url and not item.rtsp_url:
        item.rtsp_url = item.stream_url
    elif item.rtsp_url and not item.stream_url:
        item.stream_url = item.rtsp_url
    await db.commit()
    await db.refresh(item)
    _start_rtsp_worker(item)
    _enrich_camera(item, vision_worker)
    return item


@router.delete("/{camera_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_camera(camera_id: str, db: AsyncSession = Depends(get_db)):
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    await db.delete(item)
    await db.commit()


@router.post("/{camera_id}/reconnect")
async def reconnect_camera(camera_id: str, db: AsyncSession = Depends(get_db)):
    """Trigger reconnection for a camera."""
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    if camera_id == "CAM-001":
        import asyncio
        await asyncio.to_thread(vision_worker.reconnect)
        return {
            "success": True,
            "camera_id": camera_id,
            "connected": vision_worker.camera_available,
            "message": "Reconnection triggered for CAM-001",
        }
    else:
        target_url = (item.stream_url or item.rtsp_url or "").strip()
        stream_manager.reconnect(item.id, target_url)
        return {
            "success": True,
            "camera_id": camera_id,
            "connected": stream_manager.is_connected(camera_id),
            "message": f"Reconnection triggered for {camera_id}",
        }


@router.post("/{camera_id}/disconnect")
async def disconnect_camera(camera_id: str, db: AsyncSession = Depends(get_db)):
    """Disconnect remote camera stream."""
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    if camera_id == "CAM-001":
        return {
            "success": False,
            "camera_id": camera_id,
            "message": "CAM-001 is local hardware and cannot be disconnected remotely.",
        }
    stream_manager.disconnect(item.id)
    item.status = "OFFLINE"
    await db.commit()
    return {
        "success": True,
        "camera_id": camera_id,
        "connected": False,
        "message": f"Camera {camera_id} disconnected.",
    }
