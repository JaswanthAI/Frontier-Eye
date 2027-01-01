"""Shared ArcFace extraction and bounded live observation capture."""
import asyncio
import json
import logging
import threading
import time
import uuid
import warnings
from pathlib import Path
import cv2
import numpy as np
from .config import settings
from .workers import face_jobs

logger = logging.getLogger(__name__)
# InsightFace currently emits this deprecation warning for every alignment.
# Repeated live detections can otherwise flood the server log and degrade I/O.
warnings.filterwarnings(
    "ignore", message="`estimate` is deprecated", category=FutureWarning,
    module=r"insightface\\.utils\\.face_align",
)
FACE_DIR = Path(__file__).resolve().parent / "static" / "faces"
_scheduled = {}
_schedule_lock = threading.Lock()
_recent = {}
_match_cooldowns = {}
_match_lock = threading.Lock()


def normalize_embedding(value):
    try:
        array = np.asarray(json.loads(value) if isinstance(value, str) else value, dtype=np.float32)
        if array.shape != (512,) or not np.isfinite(array).all():
            return None
        norm = float(np.linalg.norm(array))
        return array / norm if norm > 1e-8 else None
    except (ValueError, TypeError):
        return None


def extract_faces(image):
    from .vision import vision_worker
    if vision_worker._face_app is None and not vision_worker.ensure_face_model():
        raise RuntimeError(vision_worker._face_error or "Face model is unavailable")
    with vision_worker._face_lock:
        app = vision_worker._face_app
        faces = app.get(image)
        # Multi-scale and padding fallback for close-ups, portraits, or tight crops
        if not faces:
            app.prepare(ctx_id=-1, det_size=(320, 320))
            faces = app.get(image)
        if not faces:
            app.prepare(ctx_id=-1, det_size=(160, 160))
            faces = app.get(image)
        if not faces:
            h, w = image.shape[:2]
            pad_y, pad_x = max(32, int(h * 0.2)), max(32, int(w * 0.2))
            padded = cv2.copyMakeBorder(image, pad_y, pad_y, pad_x, pad_x, cv2.BORDER_REFLECT_101)
            app.prepare(ctx_id=-1, det_size=(320, 320))
            padded_faces = app.get(padded)
            for pf in padded_faces:
                pf.bbox[0] = max(0, pf.bbox[0] - pad_x)
                pf.bbox[1] = max(0, pf.bbox[1] - pad_y)
                pf.bbox[2] = min(w, pf.bbox[2] - pad_x)
                pf.bbox[3] = min(h, pf.bbox[3] - pad_y)
            faces = padded_faces
        # Restore standard det_size for normal camera feeds
        app.prepare(ctx_id=-1, det_size=(640, 640))

    results = []
    h, w = image.shape[:2]
    for face in sorted(faces, key=lambda f: float(f.bbox[0])):
        x1, y1, x2, y2 = face.bbox.astype(int)
        x1, x2 = max(0, x1), min(w, x2)
        y1, y2 = max(0, y1), min(h, y2)
        embedding = normalize_embedding(face.normed_embedding)
        if embedding is None or min(x2-x1, y2-y1) < 20 or float(face.det_score) < 0.35:
            continue
        results.append({"bbox": [int(x1), int(y1), int(x2), int(y2)], "embedding": embedding,
                        "crop": image[y1:y2, x1:x2].copy(), "score": float(face.det_score)})
    return results


def decode_faces(data):
    image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        raise ValueError("Could not decode image")
    if image.shape[0] * image.shape[1] > 25_000_000:
        raise ValueError("Image exceeds 25 megapixels")
    return extract_faces(image)


def save_face(crop, identity):
    FACE_DIR.mkdir(parents=True, exist_ok=True)
    if not cv2.imwrite(str(FACE_DIR / f"{identity}.jpg"), crop):
        raise OSError("Could not save face image")
    return f"/static/faces/{identity}.jpg"


def schedule_observation(camera_id, frame, loop):
    from .vision import vision_worker
    if vision_worker._face_app is None:
        if not vision_worker.ensure_face_model():
            return
    if loop is None or not loop.is_running():
        return
    now = time.monotonic()
    with _schedule_lock:
        if now - _scheduled.get(camera_id, 0) < 2:
            return
        _scheduled[camera_id] = now
    def work():
        faces = extract_faces(frame)
        previous = _recent.get(camera_id, [])
        current = []
        for face in faces:
            embedding = face["embedding"]
            if any(now - stamp < 30 and float(embedding @ old) > 0.8 for old, stamp in previous):
                continue
            identity = f"FACE-{uuid.uuid4().hex}"
            image_path = save_face(face["crop"], identity)
            future = asyncio.run_coroutine_threadsafe(_persist(identity, camera_id, image_path, embedding), loop)
            future.result(timeout=10)
            current.append((embedding, now))
        _recent[camera_id] = ([(e, t) for e, t in previous if now - t < 30] + current)[-50:]
    face_jobs.submit(work)


async def _persist(identity, camera_id, image_path, embedding):
    """Store a live observation and create one real alert for a registered match."""
    from datetime import datetime, timezone
    from sqlalchemy import select
    from .database import AsyncSessionLocal
    from .models import Alert, FaceObservation, PersonRecord

    async with AsyncSessionLocal() as session:
        session.add(FaceObservation(id=identity, camera_id=camera_id, image_path=image_path,
                                    embedding=json.dumps(embedding.tolist()), model_name=settings.face_model))
        records = await session.scalars(
            select(PersonRecord).where(PersonRecord.model_name == settings.face_model)
        )
        best_record, best_score = None, 0.0
        for record in records:
            stored = normalize_embedding(record.embedding)
            if stored is None:
                continue
            score = float(stored @ embedding)
            if score > best_score:
                best_record, best_score = record, score

        if best_record is not None and best_score >= settings.face_match_threshold:
            key = (camera_id, best_record.id)
            now = time.monotonic()
            with _match_lock:
                last = _match_cooldowns.get(key, 0.0)
                if now - last >= 60.0:
                    _match_cooldowns[key] = now
                else:
                    best_record = None
            if best_record is not None:
                alert_id = f"ALT-FACE-{uuid.uuid4().hex[:10].upper()}"
                session.add(Alert(
                    id=alert_id,
                    alert_type="Person of Interest Match",
                    severity="HIGH",
                    camera=camera_id,
                    camera_id=camera_id,
                    location="Operations Room - Local Laptop Camera",
                    sector="Sector 1 - North Outpost",
                    timestamp=datetime.now(timezone.utc).isoformat(),
                    tracking_id="",
                    confidence=best_score,
                    status="ACTIVE",
                    description=f"FACE MATCH: {best_record.name} ({best_record.id}) matched on {camera_id} at {best_score:.3f} similarity",
                    snapshot_url=image_path,
                    assigned_to="Border Patrol Quick Response Team",
                ))
                logger.info("[Face] Registered match alert %s: %s on %s (%.3f)", alert_id, best_record.id, camera_id, best_score)
        await session.commit()
