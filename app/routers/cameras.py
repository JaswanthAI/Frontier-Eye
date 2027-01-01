"""Camera CRUD API with stream management."""
import logging
import asyncio
import time
import uuid
from datetime import datetime, timezone
from ..camera_sources import validate_source
from ..config import settings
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


def _local_camera() -> Camera:
    """Return the built-in webcam as a first-class camera even if DB was migrated without it."""
    now = datetime.now(timezone.utc)
    return Camera(
        id="CAM-001", name="Local Laptop Webcam", location="Command Console",
        sector="Sector 1 - North Outpost", status="OFFLINE", signal_quality=0,
        video_quality="640x480", fps=0, resolution="640x480", last_seen="",
        ai_processing=True, is_pinned=True, threat_level="LOW", detected_people=0,
        detected_vehicles=0, thermal_enabled=False, night_vision=False,
        latitude=34.092, longitude=75.041, rtsp_url="", stream_type="webcam",
        stream_url="", stream_username="", stream_password="", camera_type="Fixed",
        has_virtual_border=True, virtual_border_y=50.0, border_boundary_pct=50.0,
        created_at=now, updated_at=now,
    )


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
    pwd = password or ""
    if not user:
        return url
    try:
        parsed = urllib.parse.urlparse(url)
        # Skip if already has credentials
        if parsed.username:
            return url
        host = f"[{parsed.hostname}]" if ":" in (parsed.hostname or "") else parsed.hostname
        netloc = f"{urllib.parse.quote(user, safe='')}:{urllib.parse.quote(pwd, safe='')}@{host}"
        if parsed.port:
            netloc += f":{parsed.port}"
        effective = parsed._replace(netloc=netloc).geturl()
        logger.debug("[cameras] Embedded credentials into stream URL for worker")
        return effective
    except Exception:
        return url


def _start_rtsp_worker(cam: Camera) -> None:
    """Start or ensure stream_manager worker is running for a remote camera."""
    if cam.id == "CAM-001":
        return
    raw_url = (cam.stream_url or cam.rtsp_url or "").strip()
    if not raw_url:
        return
    effective_url = _build_rtsp_url(raw_url, cam.stream_username or "", cam.stream_password or "")
    worker = stream_manager.get_or_create_worker(cam.id, effective_url)
    worker.ai_processing = bool(cam.ai_processing)
    worker.border_boundary_pct = cam.border_boundary_pct or 50.0
    if worker._border_tracker:
        worker._border_tracker.update_boundary(worker.border_boundary_pct)
    worker.camera_name, worker.location, worker.sector = cam.name, cam.location, cam.sector
    worker._event_loop = asyncio.get_running_loop()
    logger.debug("[cameras] Checked RTSP worker for %s", cam.id)


def _normalize_detection(raw: dict, idx: int) -> dict:
    """Convert a stream_manager raw detection dict to BoundingBoxSchema-compatible dict."""
    bbox = raw.get("bbox") or []
    # bbox is [x1, y1, x2, y2]
    if len(bbox) == 4:
        x1, y1, x2, y2 = bbox
        x = float(x1)
        y = float(y1)
        width = float(max(0, x2 - x1))
        height = float(max(0, y2 - y1))
    else:
        x = y = width = height = 0.0

    track_id = raw.get("track_id")
    label = raw.get("label") or raw.get("category") or "object"
    cat = raw.get("category") or label
    conf = float(raw.get("confidence") or 0.0)

    return {
        "id": f"{cat[0].upper()}{track_id or idx}-{idx}",
        "type": cat,
        "label": label,
        "trackingId": str(track_id) if track_id is not None else f"UNK-{idx}",
        "confidence": conf,
        "x": x,
        "y": y,
        "width": width,
        "height": height,
        "speed": None,
        "direction": None,
        "movementTrail": [],
        "isCrossingBorder": bool(raw.get("is_crossing_border", False)),
    }


def _safe_fps(value: object) -> int:
    """Keep malformed driver/worker telemetry inside the public API contract."""
    try:
        return max(0, min(120, round(float(value or 0))))
    except (TypeError, ValueError, OverflowError):
        return 0


def _enrich_camera(cam: Camera, vision_worker) -> Camera:
    """Attach live vision data or remote stream status."""
    if cam.id == "CAM-001":
        cam.detected_people = vision_worker.person_count
        cam.detected_vehicles = vision_worker.vehicle_count
        cam.detections = vision_worker.active_bounding_boxes  # type: ignore[attr-defined]
        cam.status = "ONLINE" if vision_worker.camera_available else "OFFLINE"
        cam.connection_state = "connected" if vision_worker.camera_available else "no_signal"
        cam.connection_error = vision_worker.last_error
        if vision_worker.camera_available:
            cam.fps = max(1, _safe_fps(vision_worker.diagnostics.get("inference_fps", 0)))
            cam.signal_quality = 100
            cam.last_seen = datetime.now(timezone.utc).isoformat()
    else:
        st = stream_manager.get_worker_status(cam.id)
        cam.connection_state = st.get("connection_state", "offline")
        cam.connection_error = st.get("last_error")
        cam.fps = _safe_fps(st.get("fps", 0)) if st.get("connected") else 0
        if not st.get("connected"):
            cam.signal_quality = 0
        cam.detected_people = st.get("person_count", 0)
        cam.detected_vehicles = st.get("vehicle_count", 0)
        # Normalize raw detections to BoundingBoxSchema format
        raw_dets = st.get("detections", []) or []
        cam.detections = [  # type: ignore[attr-defined]
            _normalize_detection(d, i) for i, d in enumerate(raw_dets)
            if isinstance(d, dict)
        ]
        if st.get("connected", False):
            cam.status = "ONLINE"
        else:
            cam.status = "OFFLINE"
    return cam


@router.get("/count")
async def get_camera_count(db: AsyncSession = Depends(get_db)):
    """Return total camera count from the database."""
    ids = list(await db.scalars(select(Camera.id)))
    has_local = "CAM-001" in ids
    if not has_local:
        ids.append("CAM-001")
    online = sum(vision_worker.camera_available if cid == "CAM-001" else stream_manager.is_connected(cid) for cid in ids)
    return {"total": len(ids), "online": online, "offline": len(ids) - online}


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
    result = await db.scalars(stmt if cam_status else stmt.offset(skip).limit(limit))
    cameras = list(result)
    if not any(cam.id == "CAM-001" for cam in cameras) and not sector:
        cameras.insert(0, _local_camera())
    for cam in cameras:
        _enrich_camera(cam, vision_worker)
    return [cam for cam in cameras if cam.status == cam_status][skip:skip + limit] if cam_status else cameras




async def _get_camera_item(db: AsyncSession, camera_id: str) -> Camera | None:
    # 1. Direct exact match
    item = await db.get(Camera, camera_id)
    if item is not None:
        return item
    # CAM-001 is a built-in local device and may legitimately be absent from older DBs.
    if camera_id.strip().upper() in {"CAM-001", "CAM1", "1"}:
        return _local_camera()

    # 2. URL-decoded match
    clean_id = urllib.parse.unquote(camera_id).strip()
    if clean_id != camera_id:
        item = await db.get(Camera, clean_id)
        if item is not None:
            return item

    # 3. Dynamic numeric and variant matching (e.g. "12", "CAM 12", "CAM-012", "CAM012")
    import re
    m = re.search(r"(\d+)", clean_id)
    if m:
        num = int(m.group(1))
        candidates = [
            f"CAM-{num:03d}",
            f"CAM-{num}",
            f"CAM {num}",
            f"CAM{num:03d}",
            f"CAM{num}",
            str(num),
        ]
        for alt_id in candidates:
            if alt_id != camera_id and alt_id != clean_id:
                alt_item = await db.get(Camera, alt_id)
                if alt_item is not None:
                    return alt_item

    return await db.scalar(select(Camera).where(func.lower(Camera.id) == clean_id.lower()).limit(1))


@router.get("/{camera_id}/stream")
async def camera_stream(camera_id: str, db: AsyncSession = Depends(get_db)):
    """
    Unified MJPEG streaming endpoint for any camera (CAM-001 local laptop camera or remote RTSP).
    Consumable directly by browser <img> elements.
    """
    import asyncio
    boundary = b"--frame\r\nContent-Type: image/jpeg\r\n\r\n"
    end = b"\r\n"

    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(404, "Camera not found")
    camera_id = item.id
    # 1. CAM-001: stream from vision worker
    if camera_id == "CAM-001":
        async def laptop_generator():
            last_jpeg = None
            while True:
                jpeg = vision_worker._jpeg
                if jpeg is None:
                    standby = vision_worker._generate_standby_frame()
                    import cv2
                    ok, enc = cv2.imencode(".jpg", standby, [cv2.IMWRITE_JPEG_QUALITY, 70])
                    if ok:
                        jpeg = enc.tobytes()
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

    raw_url = (item.stream_url or item.rtsp_url or "").strip()
    effective_url = _build_rtsp_url(raw_url, item.stream_username or "", item.stream_password or "")

    logger.info("Client connected to video endpoint: /api/cameras/%s/stream", camera_id)

    worker = stream_manager.get_or_create_worker(item.id, effective_url)
    await db.close()  # Long-lived MJPEG must not hold a database connection.
    async def remote_generator():
        last_jpeg = None
        while True:
            if not worker.is_running:
                return
            jpeg = worker.latest_jpeg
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
            "Connection": "keep-alive",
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
            "rtsp_configured": False,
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
        st = stream_manager.get_worker_status(item.id)
        is_conn = st.get("connected", False)
        w = st.get("frame_width", 0)
        h = st.get("frame_height", 0)
        res_str = f"{w}x{h}" if (w and h) else item.resolution
        lat_val = f"{st.get('latency_ms', 0.0):.1f} ms" if is_conn else "N/A"
        return {
            "camera_id": camera_id,
            "status": "ONLINE" if is_conn else "OFFLINE",
            "stream_active": is_conn,
            "rtsp_configured": st.get("rtsp_configured", bool(item.stream_url or item.rtsp_url)),
            "connected": is_conn,
            "fps": st.get("fps") or (item.fps if is_conn else 0),
            "frame_width": w,
            "frame_height": h,
            "signal_quality": item.signal_quality if is_conn else 0,
            "resolution": res_str,
            "latency_ms": lat_val,
            "error": st.get("last_error") if not is_conn else None,
            "last_frame_received": st.get("last_frame_received"),
            "reconnection_status": st.get("reconnection_status", "Active"),
            "model_loaded": st.get("model_loaded", False),
            "connection_state": st.get("connection_state", "offline"),
            "frame_age_ms": st.get("frame_age_ms"),
            "dropped_frames": st.get("dropped_frames", 0),
            "person_count": st.get("person_count", 0),
            "vehicle_count": st.get("vehicle_count", 0),
            "rtsp_url": item.rtsp_url or item.stream_url,
        }


@router.post("/test-stream")
async def test_stream_connection(payload: dict):
    """Test connection to an RTSP or HTTP video stream endpoint."""
    raw_url = (payload.get("url") or payload.get("stream_url") or "").strip()
    if not raw_url:
        return {"success": False, "reachable": False, "error": "No stream URL provided"}

    user = (payload.get("username") or payload.get("stream_username") or "").strip()
    pwd = (payload.get("password") or payload.get("stream_password") or "").strip()
    effective_url = _build_rtsp_url(raw_url, user, pwd)

    stream_type = str(payload.get("stream_type") or "rtsp").lower()
    try:
        validate_source(effective_url, stream_type)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    # Reuse an existing worker for a saved source; never open it twice to probe.
    with stream_manager._lock:
        worker = next((w for w in stream_manager._workers.values() if w.stream_url == effective_url), None)
    temporary = worker is None
    if temporary:
        from ..stream_manager import CameraStreamWorker
        worker = CameraStreamWorker("probe", effective_url)
        worker.ai_processing = False
        worker.start()
    try:
        deadline = time.monotonic() + settings.camera_open_timeout_ms / 1000 + 3
        while time.monotonic() < deadline and not worker.get_status()["connected"]:
            await asyncio.sleep(0.1)
        state = worker.get_status()
        connected = state["connected"]
        return {"success": connected, "reachable": connected,
                "connection_state": state["connection_state"],
                "message": "Decoded a live video frame" if connected else None,
                "error": None if connected else state["last_error"] or "No video frame received before timeout",
                "resolution": f"{state['frame_width']}x{state['frame_height']}" if connected else None}
    finally:
        if temporary:
            await asyncio.to_thread(worker.stop)


@router.post("", response_model=CameraRead, status_code=status.HTTP_201_CREATED)
async def create_camera(payload: CameraCreate, db: AsyncSession = Depends(get_db)):
    cam_id = (payload.id or "").strip()
    if not cam_id:
        # Determine next available CAM-xxx number
        import re
        all_cams = (await db.scalars(select(Camera))).all()
        nums = []
        for c in all_cams:
            m = re.search(r"\d+", c.id)
            if m:
                nums.append(int(m.group(0)))
        next_num = max(nums) + 1 if nums else 11
        cam_id = f"CAM-{next_num:03d}"

    payload.id = cam_id
    existing = await db.get(Camera, cam_id)
    if existing:
        raise HTTPException(409, "Camera ID already exists; use Edit to update it")
    try:
        validate_source(payload.stream_url or payload.rtsp_url, payload.stream_type)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc

    data = payload.model_dump()
    data["id"] = cam_id
    data["status"] = "OFFLINE"
    data["name"] = data["name"].strip()
    if not data["name"]:
        raise HTTPException(422, "Camera name is required")
    # Default newly added cameras to pinned so they appear in active view
    data["is_pinned"] = True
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
    _enrich_camera(item, vision_worker)
    return item


@router.patch("/{camera_id}", response_model=CameraRead)
async def update_camera(camera_id: str, payload: CameraUpdate, db: AsyncSession = Depends(get_db)):
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Camera not found")
    changes = payload.model_dump(exclude_unset=True)
    if any(value is None and key != "virtual_border_y" for key, value in changes.items()):
        raise HTTPException(422, "Camera configuration fields cannot be null")
    if "stream_url" in changes or "rtsp_url" in changes:
        source = changes.get("stream_url", changes.get("rtsp_url", ""))
        try:
            source = validate_source(source, changes.get("stream_type", item.stream_type))
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
        changes["stream_url"] = changes["rtsp_url"] = source
    for key, value in changes.items():
        setattr(item, key, value)
    await db.commit()
    await db.refresh(item)
    if "stream_url" in changes and not changes["stream_url"]:
        await asyncio.to_thread(stream_manager.stop_worker, item.id)
    else:
        _start_rtsp_worker(item)
    _enrich_camera(item, vision_worker)
    return item


@router.delete("/{camera_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_camera(camera_id: str, db: AsyncSession = Depends(get_db)):
    item = await _get_camera_item(db, camera_id)
    if item is not None:
        await asyncio.to_thread(stream_manager.stop_worker, item.id)
        if item.id == "CAM-001":
            await vision_worker.stop()
        await db.delete(item)
        await db.commit()
    else:
        raise HTTPException(404, "Camera not found")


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
        target_url = _build_rtsp_url(target_url, item.stream_username or "", item.stream_password or "")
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


@router.post("/{camera_id}/snapshot")
async def save_snapshot(camera_id: str, db: AsyncSession = Depends(get_db)):
    item = await _get_camera_item(db, camera_id)
    if item is None:
        raise HTTPException(404, "Camera not found")
    jpeg = vision_worker._jpeg if item.id == "CAM-001" and vision_worker.camera_available else None
    if item.id != "CAM-001" and stream_manager.is_connected(item.id):
        with stream_manager._lock:
            jpeg = stream_manager._workers[item.id].latest_jpeg
    if jpeg is None:
        raise HTTPException(503, "No live frame available to save")
    from pathlib import Path
    folder = Path(__file__).resolve().parents[1] / "static" / "snapshots"
    filename = f"SNAP-{uuid.uuid4().hex}.jpg"
    await asyncio.to_thread((folder / filename).write_bytes, jpeg)
    return {"snapshot_url": f"/static/snapshots/{filename}"}
