"""Camera streaming, control, tracking settings, and diagnostic endpoints."""
import asyncio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, Body
from fastapi.responses import StreamingResponse, JSONResponse
from pydantic import BaseModel, Field
from ..vision import vision_worker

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
    source: str = "webcam"  # webcam | patrol | url
    url: str = ""


class BorderBoundaryPayload(BaseModel):
    border_pct: float = Field(default=50.0, ge=5.0, le=95.0)


@router.get("/video_feed")
async def video_feed():
    """
    MJPEG live stream for CAM-001 (Local Laptop Camera).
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
    return JSONResponse(vision_worker.diagnostics)


@router.get("/diagnostics")
async def camera_diagnostics():
    """Deep AI, ML Model, Hardware & Tracking Diagnostics."""
    return JSONResponse(vision_worker.diagnostics)


@router.post("/source")
async def set_camera_source(payload: SourceSelectPayload):
    """Switch stream source between local webcam ('webcam') and test patrol feed ('patrol')."""
    res = vision_worker.set_source(payload.source, payload.url)
    return {
        "success": True,
        "source": res.get("source"),
        "available": res.get("available"),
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
                await websocket.send_bytes(jpeg)
            await asyncio.sleep(_MJPEG_FRAME_INTERVAL)
    except (WebSocketDisconnect, asyncio.CancelledError):
        pass
