"""High-performance surveillance vision worker and ML pipeline.

Integrates:
  - VideoCapture singleton for Local Laptop Camera (CAM-001)
  - VisDrone & DAWN trained models (Classes: 0=person, 1=vehicle)
  - Model selection: AUTO / VISDRONE / DAWN / BOTH
  - ByteTrack persistent object tracking with stable Track IDs
  - Trajectory history & movement trail
  - Configurable tracking settings & Tracking Debug Mode
  - Virtual Border A / Border B line crossing detection with debounce
  - End-to-end ANPR & Indian license plate OCR (EasyOCR)
  - Comprehensive AI Diagnostics
"""
import asyncio
from collections import Counter, deque
from datetime import datetime, timezone, timedelta
import logging
import os
import platform
import threading
import time
from typing import Any
import uuid

import cv2
import numpy as np

from .config import settings
from .border_tracker import get_tracker, persist_threat_event
from .anpr import anpr_pipeline
from .workers import ocr_jobs

logger = logging.getLogger(__name__)

# Vehicle classes recognized by VisDrone/DAWN or COCO
VEHICLE_CLASSES = {"vehicle", "car", "truck", "bus", "motorcycle", "bicycle", "van"}

# COCO class IDs for person/vehicle filtering (pretrained YOLOv8n)
COCO_PERSON_CLS = {0}           # person
COCO_VEHICLE_CLS = {1, 2, 3, 5, 7}  # bicycle, car, motorcycle, bus, truck

# Minimum frame brightness to run inference (below = shutter closed / dark lens)
MIN_INFERENCE_BRIGHTNESS = 3.0

# ---------------------------------------------------------------------------
# AUTO Model Selection Configuration
# ---------------------------------------------------------------------------
# Brightness thresholds:
#   mean_brightness < AUTO_BLACK_THRESHOLD:
#       -> BLACK / SHUTTER CLOSED: No inference run, zero detections, no false positives.
#   AUTO_BLACK_THRESHOLD <= mean_brightness < AUTO_BRIGHTNESS_THRESHOLD:
#       -> LOW_LIGHT: DAWN model (fine-tuned for adverse weather & dark conditions).
#   mean_brightness >= AUTO_BRIGHTNESS_THRESHOLD:
#       -> BRIGHT / NORMAL: Pretrained YOLOv8n (reliable ground-level CCTV/webcam).
AUTO_BRIGHTNESS_THRESHOLD: float = 30.0   # Brightness boundary between LOW_LIGHT and BRIGHT
AUTO_BLACK_THRESHOLD: float = 3.0         # Brightness boundary below which camera is dark/closed
AUTO_SWITCH_FRAMES: int = 15              # Consecutive frames required to confirm model switch
AUTO_SWITCH_COOLDOWN: float = 2.0         # Minimum seconds between model switches (anti-oscillation)
AUTO_BRIGHTNESS_ALPHA: float = 0.1        # EMA smoothing factor: 0.9 * prev + 0.1 * curr

# Model weights locations — paths resolved relative to project root (CWD or app parent)
_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
VISDRONE_PATHS = [
    os.path.join(_ROOT, "models", "frontier_visdrone_best.pt"),
    os.path.join(_ROOT, "models", "visdrone_best.pt"),
    os.path.join(_ROOT, "weights", "visdrone_best.pt"),
    os.path.join(_ROOT, "frontier_visdrone_best.pt"),
]
DAWN_PATHS = [
    os.path.join(_ROOT, "models", "frontier_dawn_best.pt"),
    os.path.join(_ROOT, "models", "dawn_best.pt"),
    os.path.join(_ROOT, "weights", "dawn_best.pt"),
    os.path.join(_ROOT, "frontier_dawn_best.pt"),
]
PRETRAINED_PATHS = [
    os.path.join(_ROOT, "models", "yolo11s.pt"),
    os.path.join(_ROOT, "yolo11s.pt"),
    os.path.join(_ROOT, "weights", "yolo11s.pt"),
    r"yolo11s.pt",
]


class VisionWorker:
    """Owns VideoCapture (CAM-001 singleton) + ML models + Tracker + ANPR."""

    def __init__(self) -> None:
        self._task: asyncio.Task | None = None
        # On Windows, getUserMedia is the authoritative CAM-001 path. Starting
        # DirectShow first can reserve the physical device and return stale or
        # black frames just as the browser bridge tries to acquire it.
        self._stream_source: str = "browser_waiting"  # webcam | browser | patrol | rtsp
        self._custom_url: str = ""
        self._patrol_start_time: float = time.monotonic()
        self._last_detection_log_time: float = 0.0
        self._is_shutter_closed: bool = False
        self._stop = asyncio.Event()

        # Camera configuration
        # Browser frames are already displayed in their physical orientation.
        # Mirror mode remains available through the existing camera control.
        self._flip_horizontal: bool = False
        self._active_device_index: int = settings.effective_camera_index
        self._camera_available = False
        self._last_error: str | None = None
        self._frame_w: int = 1280
        self._frame_h: int = 720

        # Shared frame buffers and locks
        self._frame_lock = threading.Lock()
        self._latest_raw_frame: np.ndarray | None = None
        self._raw_frame_seq: int = 0

        # Published stream buffer
        self._stream_lock = threading.Lock()
        self._jpeg: bytes | None = None

        # Tracking state
        self._tracking_debug: bool = False
        self._min_confidence: float = 0.35
        self._iou_threshold: float = 0.45
        self._tracker_type: str = "bytetrack.yaml"
        self._track_trajectories: dict[int, deque[tuple[int, int]]] = {}
        self._track_last_seen: dict[int, float] = {}

        # Model state & AUTO configuration
        configured_model = settings.yolo_model_path or settings.yolo_model
        self._pretrained_tag = f"FRONTIER EYE [{os.path.splitext(os.path.basename(configured_model))[0].upper()}]"
        self._active_model_tag: str = self._pretrained_tag  # actual model tag for HUD
        # PRETRAINED = YOLOv8n COCO-pretrained (reliable for ground-level webcam)
        # VISDRONE   = Frontier Eye VisDrone fine-tuned (aerial/drone surveillance)
        # DAWN       = Frontier Eye DAWN fine-tuned (adverse weather + traffic)
        # AUTO       = brightness-based smart switching
        self._active_model_name: str = "PRETRAINED"  # PRETRAINED | AUTO | VISDRONE | DAWN | BOTH
        self._auto_selected_model: str = "PRETRAINED"  # PRETRAINED | DAWN | NONE
        self._candidate_auto_model: str = "PRETRAINED"
        self._candidate_auto_frame_count: int = 0
        self._last_auto_switch_time: float = 0.0
        self._last_brightness: float = 100.0
        self._brightness_ema: float | None = None
        self._environment: str = "BRIGHT"  # BRIGHT | LOW_LIGHT | BLACK
        self._visdrone_model = None
        self._dawn_model = None
        self._pretrained_model = None
        self._model_error: str | None = None
        self._specialist_loading: set[str] = set()
        self._specialist_lock = threading.Lock()

        # ANPR state
        self._tracked_plates: dict[int, dict[str, Any]] = {}
        self._plate_last_checked: dict[int, float] = {}
        self._last_anpr_db_save: dict[str, float] = {}

        # Active detection cache updated by inference thread
        self._meta_lock = threading.Lock()
        self._active_detections: list[dict[str, Any]] = []
        self._cached_p_cnt: int = 0
        self._cached_v_cnt: int = 0
        self._cached_o_cnt: int = 0
        self._cached_class_counts: dict[str, int] = {}
        self._active_track_count: int = 0
        self._inference_fps: float = 0.0
        self._inference_latency_ms: float = 0.0

        # Virtual border configuration
        self._border_boundary_pct: float = 50.0

        # Standby background
        self._standby_bg: np.ndarray | None = None

        # Capture thread
        self._capture: cv2.VideoCapture | None = None
        self._capture_thread: threading.Thread | None = None
        self._capture_running = threading.Event()

        # Inference thread
        self._inference_thread: threading.Thread | None = None
        self._inference_running = threading.Event()

        # Cached event loop
        self._event_loop: asyncio.AbstractEventLoop | None = None
        self._last_db_write: float = 0.0

        # Face analysis (InsightFace / ArcFace buffalo_l)
        self._face_app = None  # Loaded once in background.
        self._face_lock = threading.Lock()
        self._face_error = None
        self._face_loading = False
        self._face_ready = threading.Event()
        self._models_started = False
        self._camera_reconnect = threading.Event()
        self._last_frame_time = 0.0
        self._black_frame_since: float | None = None
        self._browser_session_id: str | None = None
        self._browser_camera_id: str | None = None
        self._browser_frame_sequence: int = -1
        self._browser_captured_at: float | None = None
        self._browser_received_at: float | None = None
        self._browser_session_lock = threading.Lock()
        self.ai_processing = True

    # -----------------------------------------------------------------------
    # Public Properties
    # -----------------------------------------------------------------------
    @property
    def camera_available(self) -> bool:
        return self._camera_available and time.monotonic() - self._last_frame_time < settings.camera_stale_seconds

    @property
    def active_device_index(self) -> int:
        return self._active_device_index

    @property
    def flip_horizontal(self) -> bool:
        return self._flip_horizontal

    @flip_horizontal.setter
    def flip_horizontal(self, value: bool) -> None:
        self._flip_horizontal = bool(value)

    @property
    def tracking_debug(self) -> bool:
        return self._tracking_debug

    @tracking_debug.setter
    def tracking_debug(self, value: bool) -> None:
        self._tracking_debug = bool(value)

    @property
    def _model(self):
        return self._pretrained_model or self._visdrone_model or self._dawn_model

    def _reset_tracking_state(self) -> None:
        """Reset ByteTrack tracker instances and tracking caches on model change."""
        self._track_last_seen.clear()
        self._track_trajectories.clear()
        self._tracked_plates.clear()
        self._plate_last_checked.clear()
        try:
            from .border_tracker import get_tracker
            trk = get_tracker("CAM-001")
            if trk and hasattr(trk, "reset"):
                trk.reset()
        except Exception as exc:
            logger.debug("[Vision] Error resetting border tracker: %s", exc)

        for m in [self._pretrained_model, self._dawn_model, self._visdrone_model]:
            if m is not None:
                try:
                    if hasattr(m, "predictor") and m.predictor is not None:
                        if hasattr(m.predictor, "trackers") and m.predictor.trackers:
                            for trk in m.predictor.trackers:
                                if hasattr(trk, "reset"):
                                    trk.reset()
                except Exception:
                    pass

    @property
    def active_model_name(self) -> str:
        return self._active_model_name

    @active_model_name.setter
    def active_model_name(self, value: str) -> None:
        val = value.upper().strip()
        if val in {"PRETRAINED", "AUTO", "VISDRONE", "DAWN", "BOTH"}:
            old_val = self._active_model_name
            self._active_model_name = val
            if old_val != val:
                logger.info("[Vision] Active model switched: %s -> %s", old_val, val)
                print(f"[Vision] Active model switched: {old_val} -> {val}")
                self._reset_tracking_state()
                if val == "AUTO":
                    self._candidate_auto_frame_count = 0
                    self._last_auto_switch_time = time.monotonic()
                elif val == "VISDRONE":
                    self._request_specialist_model("visdrone")
                elif val == "DAWN":
                    self._request_specialist_model("dawn")
                elif val == "BOTH":
                    self._request_specialist_model("visdrone")
                    self._request_specialist_model("dawn")

    @property
    def person_count(self) -> int:
        with self._meta_lock:
            return self._cached_p_cnt

    @property
    def vehicle_count(self) -> int:
        with self._meta_lock:
            return self._cached_v_cnt

    @property
    def other_count(self) -> int:
        with self._meta_lock:
            return self._cached_o_cnt

    @property
    def class_counts(self) -> dict[str, int]:
        with self._meta_lock:
            return dict(self._cached_class_counts)

    @property
    def active_bounding_boxes(self) -> list[dict[str, Any]]:
        with self._meta_lock:
            boxes = []
            w = float(self._frame_w or 1280)
            h = float(self._frame_h or 720)
            for d in self._active_detections:
                bbox = d.get("bbox", [0, 0, 0, 0])
                x1, y1, x2, y2 = bbox
                lbl = d.get("label", "object").lower()
                conf = d.get("confidence", 0.0)
                track_id = d.get("track_id")
                cat = "person" if lbl == "person" else ("vehicle" if lbl in VEHICLE_CLASSES else "object")
                plate_info = self._tracked_plates.get(track_id) if track_id else None
                boxes.append({
                    "id": f"det-{track_id if track_id is not None else 'x'}-{lbl}",
                    "type": cat,
                    "label": lbl.upper(),
                    "trackingId": str(track_id) if track_id is not None else "",
                    "confidence": round(conf * 100, 1),
                    "x": max(0.0, min(100.0, round((x1 / w) * 100, 1))),
                    "y": max(0.0, min(100.0, round((y1 / h) * 100, 1))),
                    "width": max(1.0, min(100.0, round(((x2 - x1) / w) * 100, 1))),
                    "height": max(1.0, min(100.0, round(((y2 - y1) / h) * 100, 1))),
                    "plate": plate_info.get("plate_text") if plate_info else None,
                    "plateConfidence": plate_info.get("ocr_confidence") if plate_info else None,
                })
            return boxes

    @property
    def tracking_status(self) -> str:
        if self._model_error or not self._camera_available:
            return "ERROR"
        with self._meta_lock:
            return "ACTIVE" if self._active_track_count > 0 else "NO OBJECTS"

    @property
    def diagnostics(self) -> dict[str, Any]:
        """Comprehensive real-time AI & Hardware Diagnostics."""
        with self._meta_lock:
            p_cnt = self._cached_p_cnt
            v_cnt = self._cached_v_cnt
            tracks = self._active_track_count
            lat = self._inference_latency_ms
            inf_fps = self._inference_fps

        has_cuda = False
        try:
            import torch
            has_cuda = torch.cuda.is_available()
        except Exception:
            pass

        # Detection status: ACTIVE, DARK/SHUTTER CLOSED, or ERROR
        if self._is_shutter_closed or self._environment == "BLACK":
            det_status = "DARK/SHUTTER CLOSED"
        elif (self._visdrone_model or self._dawn_model or self._pretrained_model):
            det_status = "ACTIVE"
        else:
            det_status = "ERROR"

        auto_sel = self._auto_selected_model if self._active_model_name == "AUTO" else self._active_model_name

        return {
            "camera_id": "CAM-001",
            "source": ("Local Laptop Camera (browser bridge)" if self._stream_source == "browser" else ("Awaiting browser camera bridge" if self._stream_source == "browser_waiting" else ("Local Laptop Camera (cv2.VideoCapture(0))" if self._stream_source == "webcam" else ("Configured RTSP camera" if self._stream_source == "rtsp" else "Patrol simulation")))),
            "stream_source": self._stream_source,
            "is_shutter_closed": self._is_shutter_closed,
            "status": "ONLINE" if self._camera_available else "NO SIGNAL",
            "resolution": f"{self._frame_w}x{self._frame_h}",
            "fps": 30 if self._camera_available else 0,
            "frame_sequence": self._raw_frame_seq,
            "browser_session_active": self._browser_session_id is not None,
            "browser_frame_sequence": self._browser_frame_sequence if self._browser_session_id else None,
            "last_frame_age_ms": round(max(0.0, time.monotonic() - self._last_frame_time) * 1000, 1) if self._last_frame_time else None,
            "inference_fps": round(inf_fps, 1),
            "inference_ms": round(lat, 1),
            "device": "CUDA GPU" if has_cuda else "CPU",
            "cuda": "ON" if has_cuda else "OFF",
            "detection_status": det_status,
            "active_model": self._active_model_name,
            "active_model_tag": getattr(self, "_active_model_tag", self._active_model_name),
            "auto_selected_model": auto_sel,
            "brightness": round(self._last_brightness, 1),
            "brightness_ema": round(self._brightness_ema, 1) if self._brightness_ema is not None else 0.0,
            "environment": self._environment,
            "visdrone_loaded": self._visdrone_model is not None,
            "dawn_loaded": self._dawn_model is not None,
            "pretrained_loaded": getattr(self, "_pretrained_model", None) is not None,
            "tracking_status": self.tracking_status,
            "tracking_algorithm": "ByteTrack",
            "active_tracks": tracks,
            "tracking_debug": self._tracking_debug,
            "anpr_status": "ACTIVE" if anpr_pipeline.is_available else "ERROR",
            "anpr_stats": anpr_pipeline.stats,
            "active_plates": [
                {
                    "track_id": tid,
                    "plate_text": p.get("plate_text"),
                    "confidence": p.get("ocr_confidence", 0.0),
                    "status": p.get("status", "NOT READABLE"),
                    "state_name": p.get("state_name", "Unknown"),
                    "is_valid_indian_format": p.get("is_valid_indian_format", False),
                }
                for tid, p in self._tracked_plates.items()
                if p.get("plate_text") and p.get("plate_text") != "NOT READABLE"
            ],
            "persons_detected": p_cnt,
            "vehicles_detected": v_cnt,
            "border_boundary_pct": self._border_boundary_pct,
            "last_error": self._last_error or self._model_error,
        }

    @property
    def metadata(self) -> dict[str, Any]:
        diag = self.diagnostics
        diag["detections"] = self.active_bounding_boxes
        diag["flip_horizontal"] = self._flip_horizontal
        return diag

    @property
    def last_error(self) -> str | None:
        return self._last_error or self._model_error

    # -----------------------------------------------------------------------
    # Lifecycle
    # -----------------------------------------------------------------------
    async def start(self) -> None:
        if self._task and not self._task.done():
            return
        self._stop.clear()
        self._event_loop = asyncio.get_running_loop()
        self._task = asyncio.create_task(self._run(), name="vision-worker")

    async def stop(self) -> None:
        self._stop.set()
        self._capture_running.clear()
        self._inference_running.clear()
        if self._task:
            try:
                await asyncio.wait_for(self._task, timeout=5.0)
            except (asyncio.TimeoutError, asyncio.CancelledError):
                pass
        self._task = None

    # -----------------------------------------------------------------------
    # Standby Generator
    # -----------------------------------------------------------------------
    def _build_standby_bg(self) -> np.ndarray:
        h, w = 480, 640
        bg = np.zeros((h, w, 3), dtype=np.uint8)
        # Tactical dark blue/slate grid
        for x in range(0, w, 40):
            cv2.line(bg, (x, 0), (x, h), (18, 28, 40), 1)
        for y in range(0, h, 40):
            cv2.line(bg, (0, y), (w, y), (18, 28, 40), 1)
        # Radar circles
        center = (w // 2, h // 2)
        for r in (50, 100, 150, 200):
            cv2.circle(bg, center, r, (22, 36, 52), 1)
        cv2.line(bg, (center[0] - 210, center[1]), (center[0] + 210, center[1]), (22, 36, 52), 1)
        cv2.line(bg, (center[0], center[1] - 210), (center[0], center[1] + 210), (22, 36, 52), 1)
        return bg

    def _generate_standby_frame(self) -> np.ndarray:
        if self._standby_bg is None:
            self._standby_bg = self._build_standby_bg()
        frame = self._standby_bg.copy()
        center = (320, 240)
        angle = (time.monotonic() * 2.5) % (2 * np.pi)
        sweep_x = int(center[0] + 150 * np.cos(angle))
        sweep_y = int(center[1] + 150 * np.sin(angle))
        cv2.line(frame, center, (sweep_x, sweep_y), (0, 230, 255), 2)
        stamp = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
        msg = self._last_error or "CAM-001 | LOCAL WEBCAM STANDBY"
        cv2.putText(
            frame, f"{msg[:45]} | {stamp}", (60, 260),
            cv2.FONT_HERSHEY_SIMPLEX, 0.45, (120, 180, 220), 1, cv2.LINE_AA
        )
        return frame

    # -----------------------------------------------------------------------
    # Stream Loop (30 FPS)
    # -----------------------------------------------------------------------
    async def _run(self) -> None:
        await asyncio.to_thread(self._start_capture)
        await asyncio.to_thread(self._render_loop)

    def _render_loop(self) -> None:
        try:
            frame_interval = 1.0 / max(10, min(60, settings.camera_fps))
            jpeg_quality = max(30, min(100, settings.jpeg_quality))

            while not self._stop.is_set():
                t0 = time.monotonic()

                with self._frame_lock:
                    raw_ref = self._latest_raw_frame

                if raw_ref is None:
                    annotated = self._generate_standby_frame()
                    detections = []
                    p_cnt = v_cnt = 0
                else:
                    annotated = raw_ref.copy()
                    with self._meta_lock:
                        detections = list(self._active_detections)
                        p_cnt = self._cached_p_cnt
                        v_cnt = self._cached_v_cnt

                h, w = annotated.shape[:2]

                # 1. Draw Virtual Border Line (Border A / Border B)
                border_y = int(h * (self._border_boundary_pct / 100.0))
                # Border line
                cv2.line(annotated, (0, border_y), (w, border_y), (0, 220, 255), 2)
                # Dashed accent line
                cv2.line(annotated, (0, border_y - 2), (w, border_y - 2), (0, 140, 255), 1)

                # Border Labels
                # Border B (Upper Region)
                cv2.putText(
                    annotated,
                    "BORDER B (RESTRICTED ZONE)",
                    (15, max(45, border_y - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 220, 255), 1, cv2.LINE_AA,
                )
                # Border A (Lower Region)
                cv2.putText(
                    annotated,
                    "BORDER A (PATROL SECTOR)",
                    (15, min(h - 15, border_y + 18)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 255, 180), 1, cv2.LINE_AA,
                )

                # 2. Draw Movement Trajectories if Debug Mode is Enabled
                if self._tracking_debug:
                    for tid, trail in list(self._track_trajectories.items()):
                        if len(trail) > 1:
                            pts = np.array(trail, np.int32).reshape((-1, 1, 2))
                            cv2.polylines(annotated, [pts], False, (0, 255, 255), 2)
                            # Draw center point
                            cv2.circle(annotated, trail[-1], 4, (0, 0, 255), -1)

                # 3. Draw Detections with Visible Track ID & Badges
                for det in detections:
                    bbox = det.get("bbox")
                    if not bbox or len(bbox) != 4:
                        continue
                    x1, y1, x2, y2 = bbox
                    x1, y1 = max(0, min(w - 1, x1)), max(0, min(h - 1, y1))
                    x2, y2 = max(0, min(w - 1, x2)), max(0, min(h - 1, y2))

                    lbl = det.get("label", "object").lower()
                    conf = det.get("confidence", 0.0)
                    track_id = det.get("track_id")
                    cat = det.get("category", "object")

                    # Tactical Colors (BGR)
                    if cat == "person":
                        box_color = (255, 215, 0)     # Cyan
                        badge_bg = (200, 160, 0)
                    elif cat == "vehicle":
                        box_color = (0, 140, 255)     # Vivid Orange/Amber
                        badge_bg = (0, 110, 220)
                    else:
                        box_color = (50, 230, 50)     # Lime green
                        badge_bg = (40, 180, 40)

                    # Bounding Box
                    cv2.rectangle(annotated, (x1, y1), (x2, y2), box_color, 2)

                    # Tactical Corner Brackets
                    blen = min(16, max(6, (x2 - x1) // 5), max(6, (y2 - y1) // 5))
                    cv2.line(annotated, (x1, y1), (x1 + blen, y1), (255, 255, 255), 2)
                    cv2.line(annotated, (x1, y1), (x1, y1 + blen), (255, 255, 255), 2)
                    cv2.line(annotated, (x2, y2), (x2 - blen, y2), (255, 255, 255), 2)
                    cv2.line(annotated, (x2, y2), (x2, y2 - blen), (255, 255, 255), 2)

                    # Prominent Badge: CLASS | ID: X | Confidence: 0.XX
                    tid_str = f"ID: {track_id}" if track_id is not None else "ID: UNTRACKED"
                    badge_line1 = f"{lbl.upper()} | {tid_str} | Confidence: {conf:.2f}"

                    # Optional Plate text for vehicles
                    plate_data = self._tracked_plates.get(track_id) if track_id else None
                    badge_line2 = None
                    if plate_data and plate_data.get("plate_text") and plate_data["plate_text"] != "NOT READABLE":
                        badge_line2 = f"PLATE: {plate_data['plate_text']} ({plate_data.get('ocr_confidence', 0):.0%})"

                    (tw1, th1), _ = cv2.getTextSize(badge_line1, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
                    badge_h = th1 + 10
                    if badge_line2:
                        (tw2, th2), _ = cv2.getTextSize(badge_line2, cv2.FONT_HERSHEY_SIMPLEX, 0.40, 1)
                        badge_w = max(tw1, tw2) + 12
                        badge_h += th2 + 6
                    else:
                        badge_w = tw1 + 12

                    bx1 = max(0, x1)
                    bx2 = min(w, bx1 + badge_w)
                    by1 = max(32, y1 - badge_h - 4)
                    by2 = by1 + badge_h

                    cv2.rectangle(annotated, (bx1, by1), (bx2, by2), badge_bg, -1)
                    cv2.putText(
                        annotated, badge_line1, (bx1 + 5, by1 + th1 + 4),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1, cv2.LINE_AA
                    )
                    if badge_line2:
                        cv2.putText(
                            annotated, badge_line2, (bx1 + 5, by2 - 4),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.40, (0, 0, 0), 1, cv2.LINE_AA
                        )

                # 4. Tactical Top Header with Dual Clocks (India IST + Global UTC)
                ist_tz = timezone(timedelta(hours=5, minutes=30))
                stamp_ist = datetime.now(ist_tz).strftime("%H:%M:%S IST")
                stamp_utc = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
                date_ist = datetime.now(ist_tz).strftime("%d %b %Y")

                cv2.rectangle(annotated, (0, 0), (w, 32), (10, 16, 26), -1)
                cv2.line(annotated, (0, 32), (w, 32), (0, 180, 220), 1)

                trk_state = f"TRK: {self.tracking_status}"
                model_tag = f"AI: {getattr(self, "_active_model_tag", self._active_model_name)}"
                src_tag = f"[{self._stream_source.upper()}]"
                flip_tag = " [FLIP]" if self._flip_horizontal else ""
                dbg_tag = " [DBG]" if self._tracking_debug else ""
                hdr = f"CAM-001 {src_tag} | P:{p_cnt} V:{v_cnt} | {trk_state} | {model_tag}{dbg_tag}{flip_tag} | {date_ist} | {stamp_ist} | {stamp_utc}"
                cv2.putText(
                    annotated, hdr, (8, 21),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 230, 255), 1, cv2.LINE_AA,
                )

                # Shutter / Dark Lens Detection & Notice
                if raw_ref is not None and self._stream_source == "webcam":
                    mean_val = float(raw_ref.mean())
                    self._is_shutter_closed = (mean_val < 1.0)
                    if self._is_shutter_closed:
                        # Draw tactical warning banner
                        cv2.rectangle(annotated, (15, h - 75), (w - 15, h - 15), (14, 24, 40), -1)
                        cv2.rectangle(annotated, (15, h - 75), (w - 15, h - 15), (0, 165, 255), 1)
                        cv2.putText(
                            annotated,
                            "[NOTICE] WEBCAM PRIVACY SHUTTER CLOSED OR LENS COVERED",
                            (25, h - 50),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.42,
                            (0, 215, 255),
                            1,
                            cv2.LINE_AA,
                        )
                        cv2.putText(
                            annotated,
                            "Slide open laptop camera shutter, or switch feed to 'Patrol Stream'.",
                            (25, h - 28),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.36,
                            (180, 200, 220),
                            1,
                            cv2.LINE_AA,
                        )

                # 5. Encode JPEG
                ok, encoded = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, jpeg_quality])
                if ok:
                    with self._stream_lock:
                        self._jpeg = encoded.tobytes()

                elapsed = time.monotonic() - t0
                sleep_time = max(0.005, frame_interval - elapsed)
                time.sleep(sleep_time)

        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Vision worker stopped unexpectedly")
            self._last_error = "vision worker failed; see server logs"
        finally:
            self._capture_running.clear()
            self._inference_running.clear()
            self._release()

    # -----------------------------------------------------------------------
    # Capture Thread
    # -----------------------------------------------------------------------
    def _start_capture(self) -> None:
        self._capture_running.set()
        self._capture_thread = threading.Thread(target=self._capture_loop, name="cam-capture", daemon=True)
        self._capture_thread.start()

    def _ensure_models_started(self) -> None:
        """Load AI only after a real frame exists, keeping API startup responsive."""
        if not settings.enable_vision or self._models_started:
            return
        self._models_started = True
        threading.Thread(target=self._load_models, name="cam-models", daemon=True).start()

    def start_browser_session(self, session_id: str, camera_id: str = "CAM-001") -> None:
        """Make one browser acquisition authoritative and invalidate previous frames."""
        session_id = session_id.strip()
        if camera_id != "CAM-001":
            raise ValueError("Browser camera_id must be CAM-001")
        if not session_id or len(session_id) > 128:
            raise ValueError("Invalid browser camera session")
        with self._browser_session_lock:
            if session_id == self._browser_session_id:
                return
            # A second tab/profile must never evict a live producer.  The
            # original owner will either stop cleanly during remount or expire
            # through the frame watchdog, after which acquisition is allowed.
            if (
                self._browser_session_id is not None
                and self._browser_received_at is not None
                and time.monotonic() - self._browser_received_at < 8.0
            ):
                logger.warning(
                    "[Vision] browser session rejected camera=%s candidate=%s active=%s reason=active lease",
                    camera_id, session_id[:8], self._browser_session_id[:8],
                )
                raise RuntimeError("CAM-001 is owned by an active browser camera session")
            replaced = self._browser_session_id
            logger.info("[Vision] browser session start camera=%s session=%s replaced=%s", camera_id, session_id[:8], (replaced or "-")[:8])
            self._browser_session_id = session_id
            self._browser_camera_id = camera_id
            self._browser_frame_sequence = -1
            self._browser_captured_at = None
            self._browser_received_at = None
            self._stream_source = "browser_waiting"
            self._camera_available = False
            self._last_error = "Awaiting fresh browser camera frame"
            if self._capture is not None:
                try:
                    self._capture.release()
                except Exception:
                    pass
                self._capture = None
            with self._frame_lock:
                self._latest_raw_frame = None
            with self._stream_lock:
                self._jpeg = None

    def stop_browser_session(self, session_id: str, camera_id: str = "CAM-001") -> None:
        with self._browser_session_lock:
            if camera_id != "CAM-001" or session_id != self._browser_session_id:
                return
            logger.info("[Vision] browser session stop camera=%s session=%s", camera_id, session_id[:8])
            self._browser_session_id = None
            self._browser_camera_id = None
            self._browser_frame_sequence = -1
            self._browser_captured_at = None
            self._browser_received_at = None
            self._stream_source = "browser_waiting"
            self._camera_available = False
            self._last_error = "Browser camera session ended"
            with self._frame_lock:
                self._latest_raw_frame = None
            with self._stream_lock:
                self._jpeg = None

    def ingest_browser_frame(self, frame: np.ndarray, session_id: str, sequence: int, captured_at: float | None = None, camera_id: str = "CAM-001") -> None:
        """Accept only ordered frames from the authoritative browser MediaStream."""
        with self._browser_session_lock:
            if camera_id != "CAM-001" or camera_id != self._browser_camera_id:
                raise RuntimeError("browser camera_id is not the active CAM-001 source")
            if session_id != self._browser_session_id:
                raise RuntimeError("browser session does not own CAM-001")
            if sequence <= self._browser_frame_sequence:
                raise RuntimeError(f"browser frame sequence must be > {self._browser_frame_sequence}, received {sequence}")
            if captured_at is None or not np.isfinite(captured_at) or abs(time.time() - captured_at) > 120:
                raise ValueError("browser frame captured_at is invalid or stale")
            if frame is None or frame.size == 0 or frame.ndim != 3:
                raise ValueError("Invalid browser camera frame")
            h, w = frame.shape[:2]
            if h < 120 or w < 160 or h > 2160 or w > 3840:
                raise ValueError("Browser camera frame dimensions are unsupported")
            if float(frame[::16, ::16].mean()) < AUTO_BLACK_THRESHOLD:
                self._camera_available = False
                self._last_error = "Browser camera produced a black frame"
                raise ValueError("Browser camera frame is black")
            self._stream_source = "browser"
            self._browser_frame_sequence = sequence
            self._browser_captured_at = captured_at
            self._browser_received_at = time.monotonic()
            with self._frame_lock:
                self._latest_raw_frame = frame
                self._raw_frame_seq += 1
            self._frame_h, self._frame_w = h, w
            self._last_frame_time = self._browser_received_at
            self._camera_available = True
            self._last_error = None
        logger.debug("[Vision] browser frame accepted camera=%s session=%s sequence=%s", camera_id, session_id[:8], sequence)
        self._ensure_models_started()

    def _open_camera(self) -> None:
        if self._capture is not None:
            try:
                self._capture.release()
            except Exception:
                pass
            self._capture = None
            time.sleep(0.2)

        # Camera 1 = Local laptop camera using DirectShow
        logger.info("[Vision] Opening local camera %s (DirectShow → Media Foundation → automatic backend)...", settings.effective_camera_index)
        from .camera_sources import open_capture
        cap = open_capture(str(settings.effective_camera_index))
        if not cap.isOpened():
            logger.error("[Vision] Local camera %s failed on all available OpenCV backends", settings.effective_camera_index)
            self._camera_available = False
            self._last_error = "No signal: local camera could not be opened by DirectShow, Media Foundation, or automatic backend"
            return

        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        # Prefer 1280x720 30FPS for crisp visual quality via DirectShow
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, settings.camera_width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, settings.camera_height)
        cap.set(cv2.CAP_PROP_FPS, settings.camera_fps)

        # Verify initial frame
        ok, test_frame = cap.read()
        if not ok or test_frame is None or test_frame.size == 0:
            time.sleep(0.1)
            ok, test_frame = cap.read()

        if not ok or test_frame is None or test_frame.size == 0:
            logger.error("[Vision] Camera opened but failed to read initial frame.")
            self._camera_available = False
            self._last_error = "DirectShow frame read failed"
            cap.release()
            return

        self._capture = cap
        self._active_device_index = settings.effective_camera_index
        self._camera_available = True
        self._last_error = None
        self._frame_h, self._frame_w = test_frame.shape[:2]

        print("CAM 01")
        print("Backend: DirectShow")
        print("Camera index: 0")
        print("Frame received: True")
        print(f"Frame shape: {test_frame.shape}")
        logger.info("CAM 01 | Backend: DirectShow | Camera index: 0 | Frame received: True | Frame shape: %s", test_frame.shape)

    # -----------------------------------------------------------------------
    # Simulated Border Patrol Frame Generator
    # -----------------------------------------------------------------------
    def _generate_patrol_frame(self) -> np.ndarray:
        t = time.monotonic() - self._patrol_start_time
        h, w = 480, 640
        frame = np.full((h, w, 3), (28, 42, 28), dtype=np.uint8)

        # Border outpost road
        cv2.rectangle(frame, (0, 190), (w, 330), (52, 54, 58), -1)
        offset = int(t * 70) % 50
        for x in range(-50 + offset, w, 50):
            cv2.line(frame, (x, 260), (x + 25, 260), (200, 200, 210), 2)

        # Border Fence line
        cv2.line(frame, (0, 180), (w, 180), (70, 90, 80), 2)
        for fx in range(0, w, 40):
            cv2.line(frame, (fx, 150), (fx, 180), (100, 120, 110), 1)

        # Moving Vehicle (Patrol SUV)
        vx = int((t * 65) % (w + 240)) - 120
        if -100 < vx < w + 50:
            cv2.rectangle(frame, (vx, 220), (vx + 150, 305), (40, 80, 150), -1)
            cv2.rectangle(frame, (vx + 25, 230), (vx + 130, 265), (100, 120, 140), -1)
            # Front/Rear Indian Number Plate
            cv2.rectangle(frame, (vx + 35, 290), (vx + 115, 307), (245, 245, 245), -1)
            cv2.putText(frame, "TN09BZ8812", (vx + 38, 303), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (10, 10, 10), 1, cv2.LINE_AA)

        # Moving Guard/Pedestrian Patrol
        px = int((w - (t * 42)) % (w + 120)) - 60
        if -40 < px < w + 40:
            cv2.circle(frame, (px + 15, 145), 10, (190, 160, 130), -1)  # Head
            cv2.rectangle(frame, (px + 5, 155), (px + 25, 210), (45, 90, 50), -1)  # Tactical uniform
            cv2.line(frame, (px + 10, 210), (px + 6, 248), (25, 25, 25), 2)  # Legs
            cv2.line(frame, (px + 20, 210), (px + 24, 248), (25, 25, 25), 2)

        return frame

    def _capture_loop(self) -> None:
        consecutive_drops = 0
        while self._capture_running.is_set():
            if self._camera_reconnect.is_set():
                self._camera_reconnect.clear()
                self._open_camera()
            if self._stream_source == "patrol":
                frame = self._generate_patrol_frame()
                ok = True
                time.sleep(0.033)
            elif self._stream_source == "browser_waiting":
                # DirectShow can claim a device while returning only black frames.
                # Wait for the browser bridge rather than immediately reopening and
                # preventing getUserMedia from acquiring the physical device.
                self._camera_available = False
                time.sleep(0.05)
                continue
            elif self._stream_source == "browser":
                if time.monotonic() - self._last_frame_time > settings.camera_stale_seconds:
                    self._camera_available = False
                    self._last_error = "Browser camera bridge stopped receiving frames"
                time.sleep(0.05)
                continue
            elif self._stream_source == "rtsp":
                from .stream_manager import stream_manager
                cid = getattr(self, "_rtsp_camera_id", "CAM-013")
                curl = getattr(self, "_rtsp_url", "")
                frame = stream_manager.get_raw_frame(cid, curl)
                if frame is not None:
                    ok = True
                else:
                    self._camera_available = False
                    self._latest_raw_frame = None
                    time.sleep(0.033)
                    continue
            else:
                if self._capture is None or not self._capture.isOpened():
                    self._open_camera()
                    if self._capture is None:
                        # Browser bridge remains available immediately; avoid hammering
                        # unavailable Windows camera drivers and starving API requests.
                        self._camera_reconnect.wait(timeout=10.0)
                        self._camera_reconnect.clear()
                    continue
                ok, frame = self._capture.read()

            if not ok or frame is None:
                consecutive_drops += 1
                if consecutive_drops > 45:
                    self._camera_available = False
                    self._latest_raw_frame = None
                    self._last_error = "Webcam frame dropped continuously. Re-initializing..."
                    time.sleep(0.5)
                    self._open_camera()
                    consecutive_drops = 0
                time.sleep(0.01)
                continue

            consecutive_drops = 0
            now = time.monotonic()
            if self._stream_source == "webcam":
                # A valid native capture must contain usable light information.
                # Sustained all-black frames are a driver/device ownership failure,
                # not a live camera. Release it so the browser bridge can recover.
                dark = float(frame[::16, ::16].mean()) < AUTO_BLACK_THRESHOLD
                if dark:
                    self._black_frame_since = self._black_frame_since or now
                    if now - self._black_frame_since >= settings.camera_stale_seconds:
                        logger.warning("[Vision] Local OpenCV camera produced black frames for %.1fs; handing CAM-001 to browser bridge", now - self._black_frame_since)
                        self._camera_available = False
                        self._last_error = "Native camera returned sustained black frames; awaiting browser camera bridge"
                        try:
                            self._capture.release()
                        except Exception:
                            pass
                        self._capture = None
                        self._stream_source = "browser_waiting"
                        self._black_frame_since = None
                        continue
                else:
                    self._black_frame_since = None
            self._camera_available = True
            self._last_frame_time = now
            self._last_error = None
            self._ensure_models_started()

            if self._flip_horizontal:
                frame = cv2.flip(frame, 1)

            with self._frame_lock:
                self._latest_raw_frame = frame
                self._raw_frame_seq += 1

            time.sleep(0.005)

    # -----------------------------------------------------------------------
    # ML Model Loader
    # -----------------------------------------------------------------------
    def _load_detector(self, paths: list[str], attribute: str, label: str, device: str) -> bool:
        """Load one detector once; specialist weights never hold up first video."""
        if getattr(self, attribute) is not None:
            return True
        from .model_registry import SharedDetector as YOLO
        for path in paths:
            if not os.path.exists(path):
                continue
            try:
                detector = YOLO(path)
                if device == "cuda":
                    detector.to("cuda")
                setattr(self, attribute, detector)
                logger.info("[Vision] %s model loaded: %s", label, path)
                return True
            except Exception as exc:
                logger.warning("[Vision] Failed to load %s model at %s: %s", label, path, exc)
        return False

    def _device(self) -> str:
        try:
            import torch
            if settings.use_gpu and torch.cuda.is_available():
                return "cuda"
        except Exception:
            pass
        return "cpu"

    def _request_specialist_model(self, kind: str) -> None:
        """Queue a requested specialist model without duplicating its load."""
        attribute = "_visdrone_model" if kind == "visdrone" else "_dawn_model"
        if getattr(self, attribute) is not None:
            return
        with self._specialist_lock:
            if kind in self._specialist_loading:
                return
            self._specialist_loading.add(kind)
        def load() -> None:
            try:
                paths = VISDRONE_PATHS if kind == "visdrone" else DAWN_PATHS
                self._load_detector(paths, attribute, kind.upper(), self._device())
            finally:
                with self._specialist_lock:
                    self._specialist_loading.discard(kind)
        threading.Thread(target=load, name=f"{kind}-model", daemon=True).start()

    def _load_models(self) -> None:
        """Bring up the primary YOLO path first; optional AI stays demand-loaded."""
        device = self._device()
        if device == "cuda":
            logger.info("[Vision] CUDA GPU available - using device 'cuda'.")
        configured = settings.yolo_model_path or settings.yolo_model
        paths = [configured, os.path.join(_ROOT, "models", configured)] + PRETRAINED_PATHS
        loaded = self._load_detector(paths, "_pretrained_model", f"Pretrained {self._pretrained_tag}", device)
        if not loaded:
            self._model_error = "No primary YOLO model weights could be loaded."
            logger.error("[Vision] %s", self._model_error)
            return
        if self._stop.is_set():
            return
        self._inference_running.set()
        self._inference_thread = threading.Thread(target=self._inference_loop, name="cam-inference", daemon=True)
        self._inference_thread.start()
        logger.info("[Vision] Primary inference pipeline active; ANPR, ArcFace and specialist models load on demand.")

    # -----------------------------------------------------------------------
    # Face Model Loader (InsightFace / ArcFace buffalo_l)
    # -----------------------------------------------------------------------
    def _load_face_model(self) -> None:
        """Load InsightFace ArcFace buffalo_l in background — non-blocking."""
        try:
            from insightface.app import FaceAnalysis
            from .config import settings as _settings
            import onnxruntime as ort
            providers = ["CPUExecutionProvider"]
            if settings.use_gpu and "CUDAExecutionProvider" in ort.get_available_providers():
                providers.insert(0, "CUDAExecutionProvider")
            else:
                logger.warning("ArcFace uses CPU: CUDAExecutionProvider is not installed/available")
            options = ort.SessionOptions()
            options.intra_op_num_threads = 2
            options.inter_op_num_threads = 1
            fa = FaceAnalysis(name=_settings.face_model, providers=providers,
                              allowed_modules=["detection", "recognition"], sess_options=options)
            fa.prepare(ctx_id=0 if providers[0] == "CUDAExecutionProvider" else -1, det_size=(640, 640))
            self._face_app = fa
            self._face_error = None
            logger.info("[Vision] InsightFace ArcFace %s loaded successfully.", _settings.face_model)
        except Exception as exc:
            logger.warning("[Vision] InsightFace failed to load (face matching unavailable): %s", exc)
            self._face_app = None
            self._face_error = str(exc)
        finally:
            self._face_loading = False
            self._face_ready.set()

    def ensure_face_model(self) -> bool:
        """Initialize ArcFace for a face request without delaying camera inference."""
        if self._face_app is not None:
            return True
        with self._face_lock:
            if self._face_app is not None:
                return True
            if not self._face_loading:
                self._face_loading = True
                self._face_ready.clear()
                threading.Thread(target=self._load_face_model, name="face-model", daemon=True).start()
        self._face_ready.wait(timeout=30.0)
        return self._face_app is not None

    # -----------------------------------------------------------------------
    # Inference Loop
    # -----------------------------------------------------------------------
    def _inference_loop(self) -> None:
        last_inferred_seq = -1
        border_tracker = get_tracker("CAM-001")

        while self._inference_running.is_set():
            with self._frame_lock:
                raw_ref = self._latest_raw_frame
                seq = self._raw_frame_seq

            if not self.ai_processing or raw_ref is None or seq == last_inferred_seq or not self.camera_available:
                time.sleep(0.005)
                continue

            last_inferred_seq = seq
            t_start = time.monotonic()
            frame = raw_ref.copy()
            h, w = frame.shape[:2]

            # -------------------------------------------------------
            # 1. Calculate Frame Brightness & Temporal Smoothing (EMA)
            # -------------------------------------------------------
            mean_brightness = float(frame[::8, ::8].mean())
            self._last_brightness = mean_brightness

            if self._brightness_ema is None:
                self._brightness_ema = mean_brightness
            else:
                self._brightness_ema = (1.0 - AUTO_BRIGHTNESS_ALPHA) * self._brightness_ema + AUTO_BRIGHTNESS_ALPHA * mean_brightness

            # Classify environmental brightness condition
            if self._brightness_ema < AUTO_BLACK_THRESHOLD:
                curr_env = "BLACK"
            elif self._brightness_ema < AUTO_BRIGHTNESS_THRESHOLD:
                curr_env = "LOW_LIGHT"
            else:
                curr_env = "BRIGHT"

            if curr_env != self._environment:
                logger.info("[AUTO] Environment changed: %s -> %s (brightness=%.1f, ema=%.1f)",
                            self._environment, curr_env, mean_brightness, self._brightness_ema)
                print(f"[AUTO] Environment changed: {self._environment} -> {curr_env} (brightness={mean_brightness:.1f}, ema={self._brightness_ema:.1f})")
                self._environment = curr_env

            # -------------------------------------------------------
            # 2. Black-Frame Safety Guard: MUST run BEFORE inference
            # -------------------------------------------------------
            # If the current frame is pitch-black (or shutter closed), skip inference
            # regardless of selected model. This strictly prevents false positives from DAWN.
            is_black_frame = (mean_brightness < AUTO_BLACK_THRESHOLD or self._brightness_ema < AUTO_BLACK_THRESHOLD)
            if self._stream_source == "webcam":
                self._is_shutter_closed = is_black_frame

            if is_black_frame:
                with self._meta_lock:
                    self._active_detections = []
                    self._cached_p_cnt = 0
                    self._cached_v_cnt = 0
                    self._cached_o_cnt = 0
                    self._cached_class_counts = {}
                    self._active_track_count = 0

                if self._active_model_name == "AUTO":
                    self._auto_selected_model = "NONE"
                    self._active_model_tag = "AUTO [NONE - DARK]"

                # Throttle slightly on black frames
                time.sleep(0.04)
                continue

            # -------------------------------------------------------
            # 3. Model Selection (Manual vs AUTO with Hysteresis)
            # -------------------------------------------------------
            model = None
            use_coco_mapping = False  # True when using pretrained COCO model
            mode = self._active_model_name

            if mode == "PRETRAINED":
                model = self._pretrained_model or self._visdrone_model
                use_coco_mapping = (model is self._pretrained_model)
                self._active_model_tag = self._pretrained_tag
            elif mode == "VISDRONE":
                model = self._visdrone_model or self._dawn_model or self._pretrained_model
                use_coco_mapping = (model is self._pretrained_model)
                self._active_model_tag = "FRONTIER EYE [VISDRONE]"
            elif mode == "DAWN":
                model = self._dawn_model or self._visdrone_model or self._pretrained_model
                use_coco_mapping = (model is self._pretrained_model)
                self._active_model_tag = "FRONTIER EYE [DAWN]"
            elif mode == "AUTO":
                # AUTO Logic:
                # NORMAL LIGHT (>= 30.0) -> PRETRAINED YOLOv8n
                # LOW LIGHT (3.0 to 30.0) -> DAWN (only if low light persists)
                target_model_name = "PRETRAINED" if self._brightness_ema >= AUTO_BRIGHTNESS_THRESHOLD else "DAWN"
                if target_model_name == "DAWN" and self._dawn_model is None:
                    self._request_specialist_model("dawn")
                    target_model_name = "PRETRAINED"

                # Check hysteresis & cooldown before switching models
                if target_model_name != self._auto_selected_model:
                    if target_model_name == self._candidate_auto_model:
                        self._candidate_auto_frame_count += 1
                    else:
                        self._candidate_auto_model = target_model_name
                        self._candidate_auto_frame_count = 1

                    now = time.monotonic()
                    frames_ok = self._candidate_auto_frame_count >= AUTO_SWITCH_FRAMES
                    cooldown_ok = (now - self._last_auto_switch_time) >= AUTO_SWITCH_COOLDOWN

                    if frames_ok and cooldown_ok:
                        old_model = self._auto_selected_model
                        self._auto_selected_model = target_model_name
                        self._last_auto_switch_time = now
                        self._candidate_auto_frame_count = 0
                        logger.info("[AUTO] Model switch: %s -> %s (brightness=%.1f, ema=%.1f)",
                                    old_model, target_model_name, mean_brightness, self._brightness_ema)
                        print(f"[AUTO] Model switch: {old_model} -> {target_model_name} (brightness={mean_brightness:.1f}, ema={self._brightness_ema:.1f})")
                        self._reset_tracking_state()
                else:
                    self._candidate_auto_model = target_model_name
                    self._candidate_auto_frame_count = 0

                # Select active model instance
                if self._auto_selected_model == "DAWN" and self._dawn_model is not None:
                    model = self._dawn_model
                    use_coco_mapping = False
                    self._active_model_tag = "AUTO [DAWN]"
                else:
                    model = self._pretrained_model or self._visdrone_model
                    use_coco_mapping = (model is self._pretrained_model)
                    self._active_model_tag = f"AUTO [{self._pretrained_tag.removeprefix('FRONTIER EYE [').removesuffix(']')}]"
            else:  # BOTH or fallback
                model = self._pretrained_model or self._visdrone_model or self._dawn_model
                use_coco_mapping = (model is self._pretrained_model)
                self._active_model_tag = self._pretrained_tag

            detections: list[dict[str, Any]] = []
            from .faces import schedule_observation
            schedule_observation("CAM-001", frame, self._event_loop)

            if model is not None:
                try:
                    # Run ByteTrack Tracking with Persistence
                    trk = self._tracker_type if (self._tracker_type and (self._tracker_type.endswith(".yaml") or self._tracker_type.endswith(".yml"))) else "bytetrack.yaml"
                    results = model.track(
                        frame,
                        tracker=trk,
                        persist=True,
                        conf=self._min_confidence,
                        iou=self._iou_threshold,
                        imgsz=480,
                        verbose=False,
                    )

                    now = time.monotonic()

                    for r in results:
                        boxes = r.boxes
                        if boxes is None or len(boxes) == 0:
                            continue

                        xyxy_all = boxes.xyxy.cpu().numpy().astype(int)
                        conf_all = boxes.conf.cpu().numpy()
                        cls_all = boxes.cls.cpu().numpy().astype(int)
                        ids_all = boxes.id.cpu().numpy().astype(int) if boxes.id is not None else None

                        for i in range(len(boxes)):
                            xyxy = xyxy_all[i].tolist()
                            conf = float(conf_all[i])
                            cls = int(cls_all[i])
                            track_id = int(ids_all[i]) if ids_all is not None else None
                            lbl = str(model.names.get(cls, cls)).lower().strip()

                            if use_coco_mapping:
                                # COCO pretrained: filter to person + vehicle only
                                if cls in COCO_PERSON_CLS:
                                    cat = "person"
                                elif cls in COCO_VEHICLE_CLS:
                                    cat = "vehicle"
                                else:
                                    # Skip non-person/vehicle COCO classes
                                    continue
                            else:
                                # Frontier Eye models: class 0=person, class 1=vehicle
                                cat = "person" if (cls == 0 or lbl == "person") else "vehicle"

                            # ---- Per-detection debug log ----
                            logger.debug(
                                "[Detection] cls=%d name=%s conf=%.3f track_id=%s bbox=%s cat=%s",
                                cls, lbl, conf, track_id, xyxy, cat
                            )

                            detections.append({
                                "label": cat,
                                "category": cat,
                                "confidence": round(conf, 4),
                                "track_id": track_id,
                                "bbox": xyxy,
                            })

                            if track_id is not None:
                                self._track_last_seen[track_id] = now
                                cx = (xyxy[0] + xyxy[2]) // 2
                                cy = (xyxy[1] + xyxy[3]) // 2
                                if track_id not in self._track_trajectories:
                                    self._track_trajectories[track_id] = deque(maxlen=30)
                                self._track_trajectories[track_id].append((cx, cy))

                                # Run ANPR for Vehicles asynchronously
                                if cat == "vehicle" and anpr_pipeline.is_available:
                                    last_chk = self._plate_last_checked.get(track_id, 0.0)
                                    # Process once or every 3 seconds if not confirmed
                                    if (now - last_chk) >= 3.0:
                                        self._plate_last_checked[track_id] = now
                                        vx1, vy1, vx2, vy2 = xyxy
                                        vx1, vy1 = max(0, vx1), max(0, vy1)
                                        vx2, vy2 = min(w, vx2), min(h, vy2)
                                        if (vx2 - vx1) > 40 and (vy2 - vy1) > 30:
                                            vcrop = frame[vy1:vy2, vx1:vx2].copy()
                                            def _async_anpr(crop=vcrop, tid=track_id, vconf=conf, box=xyxy):
                                                try:
                                                    anpr_res = anpr_pipeline.process_vehicle_crop(crop, vconf)
                                                    if anpr_res.get("plate_text") and anpr_res["plate_text"] != "NOT READABLE":
                                                        self._tracked_plates[tid] = anpr_res
                                                        plate_num = anpr_res["plate_text"]
                                                        t_now = time.monotonic()
                                                        if (t_now - self._last_anpr_db_save.get(plate_num, 0.0)) > 30.0:
                                                            self._last_anpr_db_save[plate_num] = t_now
                                                            if self._event_loop and self._event_loop.is_running():
                                                                coro = self._persist_anpr_record(tid, anpr_res, box)
                                                                self._event_loop.call_soon_threadsafe(asyncio.ensure_future, coro)
                                                except Exception as exc:
                                                    logger.warning("[Vision ANPR] Async execution failed: %s", exc)
                                            ocr_jobs.submit(_async_anpr)

                except Exception as exc:
                    logger.warning("[Vision] Tracking inference cycle failed: %s", exc)
                    self._model_error = f"Inference error: {exc}"

                        # Print detection summary per user debug requirements
            now = time.monotonic()
            raw_cnt = len(detections)
            p_cnt = sum(1 for d in detections if d["category"] == "person")
            v_cnt = sum(1 for d in detections if d["category"] == "vehicle")
            if (now - self._last_detection_log_time) >= 2.0:
                self._last_detection_log_time = now
                active_tag = getattr(self, "_active_model_tag", self._active_model_name)
                print(f"[{active_tag}] RAW YOLO DETECTIONS: {raw_cnt} | PERSON: {p_cnt} | VEHICLE: {v_cnt} | brightness={mean_brightness:.1f}")
                if detections:
                    for d in detections:
                        x1,y1,x2,y2 = d["bbox"]
                        print(f"  DETECTION: label={d['label']} category={d['category']} "
                              f"conf={d['confidence']:.3f} track_id={d.get('track_id','N/A')} "
                              f"bbox=({x1},{y1},{x2},{y2})")

            # Prune stale trajectories (not seen for > 10 seconds)
            now = time.monotonic()
            stale_ids = [tid for tid, last_t in self._track_last_seen.items() if (now - last_t) > 10.0]
            for tid in stale_ids:
                self._track_trajectories.pop(tid, None)
                self._track_last_seen.pop(tid, None)
                self._tracked_plates.pop(tid, None)

            # Virtual Border Line Crossing, Loitering, Crowd, Depth Zones
            if border_tracker is not None and detections:
                threats = border_tracker.process_detections(
                    detections=detections,
                    frame_height=h,
                    frame_width=w,
                    camera_name="Local Laptop Camera",
                    location="Operations Room",
                    sector="Sector 1 - North Outpost",
                    frame=frame,
                )
                if threats and self._event_loop and self._event_loop.is_running():
                    for te in threats:
                        self._event_loop.call_soon_threadsafe(asyncio.ensure_future, persist_threat_event(te))

            # Compute counts
            p_cnt = sum(1 for d in detections if d["category"] == "person")
            v_cnt = sum(1 for d in detections if d["category"] == "vehicle")
            o_cnt = len(detections) - p_cnt - v_cnt
            class_counts = dict(Counter(d["label"] for d in detections))
            tracks_cnt = len({d["track_id"] for d in detections if d.get("track_id") is not None})

            # Inference Latency
            latency_ms = (time.monotonic() - t_start) * 1000.0
            inf_fps = 1000.0 / max(latency_ms, 1.0)

            # Update cache
            with self._meta_lock:
                self._active_detections = detections
                self._cached_p_cnt = p_cnt
                self._cached_v_cnt = v_cnt
                self._cached_o_cnt = o_cnt
                self._cached_class_counts = class_counts
                self._active_track_count = tracks_cnt
                self._inference_latency_ms = latency_ms
                self._inference_fps = inf_fps

            # Rate-limited DB write for DetectionEvent
            if detections and (now - self._last_db_write) >= 3.0:
                self._last_db_write = now
                stamp = datetime.now(timezone.utc).isoformat()
                if self._event_loop and self._event_loop.is_running():
                    coro = self._persist_detections(detections, stamp)
                    self._event_loop.call_soon_threadsafe(asyncio.ensure_future, coro)

            time.sleep(max(0.001, 1 / settings.inference_fps - latency_ms / 1000))

    # -----------------------------------------------------------------------
    # DB Persistence
    # -----------------------------------------------------------------------
    async def _persist_detections(self, detections: list[dict], stamp: str) -> None:
        try:
            from .database import AsyncSessionLocal
            from .models import DetectionEvent
            from datetime import datetime as dt
            captured_at = dt.fromisoformat(stamp)
            async with AsyncSessionLocal() as session:
                for det in detections[:10]:
                    evt_type = "PERSON_DETECTED" if det["category"] == "person" else "VEHICLE_DETECTED"
                    tid = det.get("track_id")
                    plate_info = self._tracked_plates.get(tid) if tid else None
                    plate_text = plate_info.get("plate_text") if plate_info else None
                    event = DetectionEvent(
                        camera_id="CAM-001",
                        label=det["label"],
                        confidence=det["confidence"],
                        track_id=tid,
                        anomaly_score=None,
                        captured_at=captured_at,
                    )
                    session.add(event)
                await session.commit()
        except Exception:
            logger.exception("Detection persistence failed")

    async def _persist_anpr_record(self, track_id: int, anpr_res: dict, bbox: list[int]) -> None:
        """Persist recognized vehicle plate to VehicleRecord database."""
        try:
            from .database import AsyncSessionLocal
            from .models import VehicleRecord, SuspectVehicle
            from sqlalchemy import select

            plate_num = anpr_res.get("plate_text", "")
            if not plate_num or plate_num == "NOT READABLE":
                return

            async with AsyncSessionLocal() as session:
                # Check if suspect
                suspect_res = await session.execute(
                    select(SuspectVehicle).where(SuspectVehicle.plate_number == plate_num)
                )
                suspect = suspect_res.scalar_one_or_none()

                rec = VehicleRecord(
                    id=f"VEH-{uuid.uuid4().hex[:10].upper()}",
                    camera_id="CAM-001",
                    camera_name="Local Laptop Camera",
                    location="Operations Room - Local Laptop Camera",
                    sector="Sector 1 - North Outpost",
                    tracking_id=track_id,
                    plate_number=plate_num,
                    plate_confidence=float(anpr_res.get("ocr_confidence", 0.85)),
                    plate_low_confidence=(anpr_res.get("status") == "LOW CONFIDENCE"),
                    vehicle_type="vehicle",
                    vehicle_color="Unknown",
                    snapshot_path="",
                    plate_crop_path="",
                    is_suspect=suspect is not None,
                    suspect_vehicle_id=suspect.id if suspect else None,
                    status="SUSPECT" if suspect else "CLEAR",
                    bbox=str(bbox),
                    detected_at=datetime.now(timezone.utc),
                )
                session.add(rec)

                # Generate high-severity Alert if suspect vehicle
                if suspect is not None:
                    from .models import Alert
                    alt = Alert(
                        id=f"ALT-VEH-{uuid.uuid4().hex[:8].upper()}",
                        alert_type="Unauthorized / Suspect Vehicle Detected",
                        severity="CRITICAL",
                        camera="CAM-001",
                        camera_id="CAM-001",
                        location="Operations Room - Local Laptop Camera",
                        sector="Sector 1 - North Outpost",
                        timestamp=datetime.now(timezone.utc).isoformat(),
                        tracking_id=str(track_id),
                        confidence=float(anpr_res.get("ocr_confidence", 0.85)),
                        status="ACTIVE",
                        description=f"Suspect vehicle identified with plate {plate_num} (Severity: {suspect.severity})",
                        snapshot_url="",
                        assigned_to="Border Patrol Quick Response Team",
                    )
                    session.add(alt)

                await session.commit()
                logger.info("[ANPR] Saved VehicleRecord for plate %s (Track ID: %d)", plate_num, track_id)
        except Exception as exc:
            logger.error("[ANPR] Failed to persist VehicleRecord: %s", exc)

    def set_source(self, source: str, url: str = "", camera_id: str = "") -> dict:
        source = source.lower().strip()
        if source in ("patrol", "simulation", "test"):
            self._stream_source = "patrol"
            self._camera_available = True
            self._last_error = None
            self._patrol_start_time = time.monotonic()
            logger.info("[Vision] Switched camera stream source to: PATROL SIMULATION")
        elif source in ("rtsp", "remote", "phone"):
            clean_url = url.strip()
            if not clean_url:
                logger.warning("[Vision] RTSP stream source requested with empty URL — preserving current source (%s) to prevent blank feed.", self._stream_source)
                return {
                    "source": self._stream_source,
                    "available": self._camera_available,
                    "camera_id": getattr(self, "_rtsp_camera_id", "CAM-001"),
                    "stream_url": getattr(self, "_rtsp_url", ""),
                }
            self._stream_source = "rtsp"
            self._rtsp_url = clean_url
            self._rtsp_camera_id = camera_id.strip() or "CAM-013"
            self._camera_available = False
            self._last_error = "Connecting"
            from .stream_manager import stream_manager
            stream_manager.get_or_create_worker(self._rtsp_camera_id, self._rtsp_url)
            logger.info("[Vision] Switched camera stream source to: RTSP (%s, URL: %s)", self._rtsp_camera_id, self._rtsp_url)
        elif source == "webcam" or source == "local":
            self._stream_source = "webcam"
            self._camera_reconnect.set()
            logger.info("[Vision] Switched camera stream source to: LOCAL WEBCAM")
        return {
            "source": self._stream_source,
            "available": self._camera_available,
            "camera_id": getattr(self, "_rtsp_camera_id", "CAM-001"),
            "stream_url": getattr(self, "_rtsp_url", ""),
        }

    def reconnect(self) -> None:
        logger.info("Triggering camera device re-scan...")
        self._stream_source = "webcam"
        self._camera_reconnect.set()

    def _release(self) -> None:
        self._capture_running.clear()
        self._inference_running.clear()
        if self._capture_thread and self._capture_thread.is_alive():
            self._capture_thread.join(timeout=2.0)
        if self._inference_thread and self._inference_thread.is_alive():
            self._inference_thread.join(timeout=2.0)
        if self._capture is not None:
            try:
                self._capture.release()
            except Exception:
                pass
            self._capture = None
        self._camera_available = False
        logger.info("Vision worker resources released.")


vision_worker = VisionWorker()

