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
    os.path.join(_ROOT, "models", "yolov8n.pt"),
    os.path.join(_ROOT, "yolov8n.pt"),
    os.path.join(_ROOT, "weights", "yolov8n.pt"),
    r"yolov8n.pt",
]


class VisionWorker:
    """Owns VideoCapture (CAM-001 singleton) + ML models + Tracker + ANPR."""

    def __init__(self) -> None:
        self._task: asyncio.Task | None = None
        self._stream_source: str = "webcam"  # "webcam" | "patrol" | "url"
        self._custom_url: str = ""
        self._patrol_start_time: float = time.monotonic()
        self._last_detection_log_time: float = 0.0
        self._is_shutter_closed: bool = False
        self._stop = asyncio.Event()

        # Camera configuration
        self._flip_horizontal: bool = True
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
        self._active_model_tag: str = "FRONTIER EYE [YOLOv8n]"  # actual model tag for HUD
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
        self._face_app = None  # Loaded lazily in _load_models

    # -----------------------------------------------------------------------
    # Public Properties
    # -----------------------------------------------------------------------
    @property
    def camera_available(self) -> bool:
        return self._camera_available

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
            "source": "Local Laptop Camera (cv2.VideoCapture(0))" if self._stream_source == "webcam" else "Border Patrol Simulation Feed",
            "stream_source": self._stream_source,
            "is_shutter_closed": self._is_shutter_closed,
            "status": "ONLINE" if self._camera_available else "NO SIGNAL",
            "resolution": f"{self._frame_w}x{self._frame_h}",
            "fps": 30 if self._camera_available else 0,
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
        try:
            await asyncio.to_thread(self._start_capture)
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
                await asyncio.sleep(sleep_time)

        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Vision worker stopped unexpectedly")
            self._last_error = "vision worker failed; see server logs"
        finally:
            self._capture_running.clear()
            self._inference_running.clear()
            await asyncio.to_thread(self._release)

    # -----------------------------------------------------------------------
    # Capture Thread
    # -----------------------------------------------------------------------
    def _start_capture(self) -> None:
        self._open_camera()
        if self._camera_available:
            self._capture_running.set()
            self._capture_thread = threading.Thread(
                target=self._capture_loop, name="cam-capture", daemon=True
            )
            self._capture_thread.start()
            logger.info("Camera capture thread started on device index %d.", self._active_device_index)

        threading.Thread(target=self._load_models, name="cam-models", daemon=True).start()

    def _open_camera(self) -> None:
        if self._capture is not None:
            try:
                self._capture.release()
            except Exception:
                pass
            self._capture = None
            time.sleep(0.2)

        # Camera 1 = Local laptop camera using DirectShow
        logger.info("[Vision] Opening Camera 0 with DirectShow: cv2.VideoCapture(0, cv2.CAP_DSHOW)...")
        cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)
        if not cap.isOpened():
            logger.error("[Vision] cv2.VideoCapture(0, cv2.CAP_DSHOW) failed to open!")
            self._camera_available = False
            self._last_error = "Failed to open Camera 0 with DirectShow"
            return

        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        # Prefer 1280x720 30FPS for crisp visual quality via DirectShow
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
        cap.set(cv2.CAP_PROP_FPS, 30)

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
        self._active_device_index = 0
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
            if self._capture is None or not self._capture.isOpened():
                time.sleep(0.2)
                continue

            if self._stream_source == "patrol":
                frame = self._generate_patrol_frame()
                ok = True
                time.sleep(0.033)
            else:
                ok, frame = self._capture.read()

            if not ok or frame is None:
                consecutive_drops += 1
                if consecutive_drops > 45:
                    self._camera_available = False
                    self._last_error = "Webcam frame dropped continuously. Re-initializing..."
                    time.sleep(0.5)
                    self._open_camera()
                    consecutive_drops = 0
                time.sleep(0.01)
                continue

            consecutive_drops = 0
            self._camera_available = True
            self._last_error = None

            if self._flip_horizontal:
                frame = cv2.flip(frame, 1)

            with self._frame_lock:
                self._latest_raw_frame = frame
                self._raw_frame_seq += 1

            time.sleep(0.005)

    # -----------------------------------------------------------------------
    # ML Model Loader
    # -----------------------------------------------------------------------
    def _load_models(self) -> None:
        device = "cpu"
        try:
            import torch
            if torch.cuda.is_available():
                device = "cuda"
                logger.info("[Vision] CUDA GPU available - using device 'cuda'.")
        except Exception:
            pass

        from ultralytics import YOLO

        # 1. Load VisDrone Model
        vis_loaded = False
        for p in VISDRONE_PATHS:
            if os.path.exists(p):
                try:
                    self._visdrone_model = YOLO(p)
                    if device == "cuda":
                        try:
                            self._visdrone_model.to("cuda")
                        except Exception:
                            pass
                    logger.info("[Vision] VisDrone model loaded successfully: %s", p)
                    vis_loaded = True
                    break
                except Exception as exc:
                    logger.warning("[Vision] Failed to load VisDrone at %s: %s", p, exc)

        # 2. Load DAWN Model
        dawn_loaded = False
        for p in DAWN_PATHS:
            if os.path.exists(p):
                try:
                    self._dawn_model = YOLO(p)
                    if device == "cuda":
                        try:
                            self._dawn_model.to("cuda")
                        except Exception:
                            pass
                    logger.info("[Vision] DAWN model loaded successfully: %s", p)
                    dawn_loaded = True
                    break
                except Exception as exc:
                    logger.warning("[Vision] Failed to load DAWN at %s: %s", p, exc)

        # 3. Load Pretrained YOLOv8n (COCO) - most reliable for local laptop webcam
        pre_loaded = False
        for p_path in PRETRAINED_PATHS:
            if os.path.exists(p_path):
                try:
                    self._pretrained_model = YOLO(p_path)
                    if device == "cuda":
                        try:
                            self._pretrained_model.to("cuda")
                        except Exception:
                            pass
                    logger.info("[Vision] Pretrained YOLOv8n loaded: %s", p_path)
                    pre_loaded = True
                    break
                except Exception as exc:
                    logger.warning("[Vision] Failed to load pretrained at %s: %s", p_path, exc)

        if not vis_loaded and not dawn_loaded and not pre_loaded:
            self._model_error = "No YOLO model weights could be loaded."
            logger.error("[Vision] %s", self._model_error)
            return

        logger.info("[Vision] Model load summary: visdrone=%s, dawn=%s, pretrained=%s",
                    vis_loaded, dawn_loaded, pre_loaded)

        # Pre-warm ANPR Reader in background
        threading.Thread(target=anpr_pipeline._get_reader, name="anpr-prewarm", daemon=True).start()

        # Load InsightFace / ArcFace buffalo_l (lazy, non-blocking)
        threading.Thread(target=self._load_face_model, name="face-model", daemon=True).start()

        # Start Inference Pipeline Thread
        self._inference_running.set()
        self._inference_thread = threading.Thread(
            target=self._inference_loop, name="cam-inference", daemon=True
        )
        self._inference_thread.start()
        logger.info("[Vision] Inference pipeline thread active.")

    # -----------------------------------------------------------------------
    # Face Model Loader (InsightFace / ArcFace buffalo_l)
    # -----------------------------------------------------------------------
    def _load_face_model(self) -> None:
        """Load InsightFace ArcFace buffalo_l in background — non-blocking."""
        try:
            from insightface.app import FaceAnalysis
            from .config import settings as _settings
            providers = ["CPUExecutionProvider"]  # safe with YOLO on CUDA
            fa = FaceAnalysis(name=_settings.face_model, providers=providers)
            fa.prepare(ctx_id=-1, det_size=(320, 320))
            self._face_app = fa
            logger.info("[Vision] InsightFace ArcFace %s loaded successfully.", _settings.face_model)
        except Exception as exc:
            logger.warning("[Vision] InsightFace failed to load (face matching unavailable): %s", exc)
            self._face_app = None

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

            if raw_ref is None or seq == last_inferred_seq:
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
                self._active_model_tag = "FRONTIER EYE [YOLOv8n]"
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
                    self._active_model_tag = "AUTO [YOLOv8n]"
            else:  # BOTH or fallback
                model = self._pretrained_model or self._visdrone_model or self._dawn_model
                use_coco_mapping = (model is self._pretrained_model)
                self._active_model_tag = "FRONTIER EYE [YOLOv8n]"

            detections: list[dict[str, Any]] = []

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

                                # Run ANPR for Vehicles
                                if cat == "vehicle" and anpr_pipeline.is_available:
                                    last_chk = self._plate_last_checked.get(track_id, 0.0)
                                    # Process once or every 3 seconds if not confirmed
                                    if (now - last_chk) >= 3.0:
                                        self._plate_last_checked[track_id] = now
                                        vx1, vy1, vx2, vy2 = xyxy
                                        vx1, vy1 = max(0, vx1), max(0, vy1)
                                        vx2, vy2 = min(w, vx2), min(h, vy2)
                                        if (vx2 - vx1) > 40 and (vy2 - vy1) > 30:
                                            vcrop = frame[vy1:vy2, vx1:vx2]
                                            anpr_res = anpr_pipeline.process_vehicle_crop(vcrop, conf)
                                            if anpr_res.get("plate_text") and anpr_res["plate_text"] != "NOT READABLE":
                                                self._tracked_plates[track_id] = anpr_res
                                                # Rate-limit DB persistence
                                                plate_num = anpr_res["plate_text"]
                                                if (now - self._last_anpr_db_save.get(plate_num, 0.0)) > 30.0:
                                                    self._last_anpr_db_save[plate_num] = now
                                                    if self._event_loop and self._event_loop.is_running():
                                                        coro = self._persist_anpr_record(track_id, anpr_res, xyxy)
                                                        self._event_loop.call_soon_threadsafe(asyncio.ensure_future, coro)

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

            time.sleep(0.001)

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
            pass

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

    def set_source(self, source: str, url: str = "") -> dict:
        source = source.lower().strip()
        if source in ("patrol", "simulation", "test"):
            self._stream_source = "patrol"
            self._camera_available = True
            self._last_error = None
            self._patrol_start_time = time.monotonic()
            logger.info("[Vision] Switched camera stream source to: PATROL SIMULATION")
        elif source == "webcam" or source == "local":
            self._stream_source = "webcam"
            self._open_camera()
            logger.info("[Vision] Switched camera stream source to: LOCAL WEBCAM")
        return {"source": self._stream_source, "available": self._camera_available}

    def reconnect(self) -> None:
        logger.info("Triggering camera device re-scan...")
        self._open_camera()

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

