"""Camera streaming, control, tracking settings, and diagnostic endpoints."""
import asyncio
import logging
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, Body, Request, HTTPException
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel, Field
from ..vision import vision_worker

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/camera", tags=["camera"])

_MJPEG_FRAME_INTERVAL = 0.033


class TrackingConfigPayload(BaseModel):
    tracker_type: str = "bytetrack.yaml"
    tracking_debug: bool | None = None
    min_confidence: float = Field(default=0.35, ge=0.05, le=1.0)
    iou_threshold: float = Field(default=0.45, ge=0.05, le=1.0)


class ModelSelectPayload(BaseModel):
    model_name: str  # AUTO | PRETRAINED | VISDRONE | DAWN | BOTH


class SourceSelectPayload(BaseModel):
    source: str = "webcam"  # webcam | patrol | rtsp
    url: str = ""
    camera_id: str = ""


class BorderBoundaryPayload(BaseModel):
    border_pct: float = Field(default=50.0, ge=5.0, le=95.0)


class BrowserSessionPayload(BaseModel):
    session_id: str
    camera_id: str = "CAM-001"


@router.post("/browser-session/start", status_code=204)
async def start_browser_camera_session(payload: BrowserSessionPayload):
    try:
        await asyncio.to_thread(vision_worker.start_browser_session, payload.session_id, payload.camera_id)
    except RuntimeError as exc:
        logger.warning("[Camera] browser session rejected 409 camera=%s session=%s reason=%s", payload.camera_id, payload.session_id[:8], exc)
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.post("/browser-session/stop", status_code=204)
async def stop_browser_camera_session(payload: BrowserSessionPayload):
    await asyncio.to_thread(vision_worker.stop_browser_session, payload.session_id, payload.camera_id)


@router.post("/browser-frame", status_code=204)
async def browser_camera_frame(request: Request):
    """Ingest one ordered latest webcam frame captured by the browser."""
    if request.headers.get("content-type", "").split(";", 1)[0] not in {"image/jpeg", "image/webp"}:
        raise HTTPException(415, "Browser camera frame must be JPEG or WEBP")
    data = await request.body()
    if not data or len(data) > 2 * 1024 * 1024:
        raise HTTPException(413, "Browser camera frame must be between 1 byte and 2 MB")
    import cv2
    import numpy as np
    frame = await asyncio.to_thread(cv2.imdecode, np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(400, "Could not decode browser camera frame")
    session_id = request.headers.get("x-camera-session-id", "")
    camera_id = request.headers.get("x-camera-id", "")
    try:
        sequence = int(request.headers.get("x-camera-frame-sequence", "-1"))
        captured_at = float(request.headers.get("x-camera-captured-at", "0")) or None
    except ValueError as exc:
        raise HTTPException(400, "Invalid browser camera frame metadata") from exc
    try:
        vision_worker.ingest_browser_frame(frame, session_id, sequence, captured_at, camera_id)
    except RuntimeError as exc:
        logger.warning("[Camera] browser frame rejected 409 camera=%s session=%s sequence=%s reason=%s", camera_id or "-", session_id[:8] or "-", sequence, exc)
        raise HTTPException(409, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


@router.get("/video_feed")
async def video_feed():
    """
    MJPEG live stream for CAM-001 (Local Laptop Camera or active RTSP/Patrol feed).
    Zero queue-lag direct JPEG buffer polling at ~30 FPS.
    """
    async def frames():
        boundary = b"--frame\r\nContent-Type: image/jpeg\r\n\r\n"
        end = b"\r\n"
        last_jpeg: bytes | None = None
        consecutive_none = 0

        while True:
            jpeg = vision_worker._jpeg

            if jpeg is None:
                consecutive_none += 1
                if consecutive_none > 80:
                    # Provide standby jpeg
                    standby = vision_worker._generate_standby_frame()
                    import cv2
                    ok, enc = cv2.imencode(".jpg", standby, [cv2.IMWRITE_JPEG_QUALITY, 60])
                    if ok:
                        yield boundary + enc.tobytes() + end
                    consecutive_none = 0
                await asyncio.sleep(0.1)
                continue

            consecutive_none = 0

            if jpeg is not last_jpeg:
                last_jpeg = jpeg
                yield boundary + jpeg + end

            await asyncio.sleep(_MJPEG_FRAME_INTERVAL)

    return StreamingResponse(
        frames(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate",
            "Pragma": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.get("/status")
async def camera_status():
    """Returns camera state, counts, active detections, and diagnostics."""
    diag = dict(vision_worker.diagnostics)
    from ..stream_manager import stream_manager
    active_cam_id = getattr(vision_worker, "_rtsp_camera_id", "") or "CAM-013"
    st = stream_manager.get_worker_status(active_cam_id)
    diag["rtsp_configured"] = st.get("rtsp_configured", False)
    diag["connected"] = st.get("connected", False) if diag.get("stream_source") == "rtsp" else vision_worker.camera_available
    diag["last_frame_received"] = st.get("last_frame_received")
    diag["frame_width"] = st.get("frame_width", 0) or vision_worker.metadata.get("frame_width", 1280)
    diag["frame_height"] = st.get("frame_height", 0) or vision_worker.metadata.get("frame_height", 720)
    diag["reconnection_status"] = st.get("reconnection_status", "Active")
    return JSONResponse(diag)


@router.get("/diagnostics")
async def camera_diagnostics():
    """Deep AI, ML Model, Hardware & Tracking Diagnostics."""
    return JSONResponse(vision_worker.diagnostics)


@router.post("/source")
async def set_camera_source(payload: SourceSelectPayload):
    """Switch stream source between local webcam ('webcam'), patrol simulation ('patrol'), or remote RTSP ('rtsp')."""
    res = await asyncio.to_thread(vision_worker.set_source, payload.source, payload.url, payload.camera_id)
    return {
        "success": True,
        "source": res.get("source"),
        "available": res.get("available"),
        "camera_id": res.get("camera_id"),
        "stream_url": res.get("stream_url"),
    }


@router.post("/flip")
async def toggle_camera_flip():
    """Toggle horizontal flip (mirror mode)."""
    vision_worker.flip_horizontal = not vision_worker.flip_horizontal
    return {
        "success": True,
        "flip_horizontal": vision_worker.flip_horizontal,
        "message": f"Camera horizontal flip {'enabled' if vision_worker.flip_horizontal else 'disabled'}",
    }


@router.post("/reconnect")
async def reconnect_camera():
    """Safely trigger camera auto-scan and re-initialization."""
    await asyncio.to_thread(vision_worker.reconnect)
    return {
        "success": True,
        "available": vision_worker.camera_available,
        "device_index": vision_worker.active_device_index,
        "error": vision_worker.last_error,
    }


@router.post("/tracking/debug")
async def toggle_tracking_debug(enabled: bool | None = None):
    """Toggle or set tracking debug mode (draws center points, trajectories, zones)."""
    if enabled is not None:
        vision_worker.tracking_debug = enabled
    else:
        vision_worker.tracking_debug = not vision_worker.tracking_debug
    return {
        "success": True,
        "tracking_debug": vision_worker.tracking_debug,
        "message": f"Tracking debug mode {'active' if vision_worker.tracking_debug else 'inactive'}",
    }


@router.post("/tracking/config")
async def update_tracking_config(payload: TrackingConfigPayload):
    """Update tracker settings (ByteTrack, confidence threshold, IoU threshold)."""
    if payload.tracking_debug is not None:
        vision_worker.tracking_debug = payload.tracking_debug
    vision_worker._min_confidence = payload.min_confidence
    vision_worker._iou_threshold = payload.iou_threshold
    t_type = payload.tracker_type
    if t_type and not (t_type.endswith(".yaml") or t_type.endswith(".yml")):
        t_type = f"{t_type}.yaml"
    vision_worker._tracker_type = t_type
    return {
        "success": True,
        "tracker_type": vision_worker._tracker_type,
        "tracking_debug": vision_worker.tracking_debug,
        "min_confidence": vision_worker._min_confidence,
        "iou_threshold": vision_worker._iou_threshold,
    }


@router.post("/model/select")
async def select_model(payload: ModelSelectPayload):
    """Select active model: AUTO, PRETRAINED, VISDRONE, DAWN, BOTH."""
    vision_worker.active_model_name = payload.model_name
    return {
        "success": True,
        "active_model": vision_worker.active_model_name,
        "active_model_tag": getattr(vision_worker, "_active_model_tag", vision_worker.active_model_name),
        "auto_selected_model": getattr(vision_worker, "_auto_selected_model", vision_worker.active_model_name),
    }


@router.post("/border/boundary")
async def set_border_boundary(payload: BorderBoundaryPayload):
    """Adjust border boundary line percentage (0-100%)."""
    vision_worker._border_boundary_pct = payload.border_pct
    from ..border_tracker import get_tracker
    trk = get_tracker("CAM-001")
    if trk:
        trk.update_boundary(payload.border_pct)
    return {
        "success": True,
        "border_boundary_pct": vision_worker._border_boundary_pct,
    }


@router.websocket("/ws")
async def camera_ws(websocket: WebSocket):
    """WebSocket binary frame stream."""
    await websocket.accept()
    last_jpeg: bytes | None = None
    try:
        while True:
            jpeg = vision_worker._jpeg
            if jpeg is not None and jpeg is not last_jpeg:
                last_jpeg = jpeg
                await asyncio.wait_for(websocket.send_bytes(jpeg), timeout=5)
            await asyncio.sleep(_MJPEG_FRAME_INTERVAL)
    except (WebSocketDisconnect, asyncio.CancelledError, asyncio.TimeoutError, RuntimeError):
        pass
