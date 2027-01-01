"""Persistent registration, record CRUD and ArcFace similarity search."""
import asyncio
import base64
import json
import time
import uuid
import cv2
from pathlib import Path
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from ..config import settings
from ..database import get_db
from ..models import PersonRecord, FaceObservation, DetectionEvent
from ..faces import decode_faces, normalize_embedding, save_face

router = APIRouter(prefix="/persons", tags=["persons"])
_STATIC_DIR = Path(__file__).resolve().parents[1] / "static"


def _normalize_static_image_url(image_path: str | None) -> str | None:
    """Return a canonical /static/... URL only when it resolves inside _STATIC_DIR."""
    if not image_path:
        return None
    candidate = image_path.replace("\\", "/").strip()
    for prefix in ("/app/static/", "app/static/", "/static/", "static/"):
        if candidate.startswith(prefix):
            candidate = candidate[len(prefix):]
            break
    candidate = candidate.lstrip("/")
    if not candidate or candidate.startswith("/") or ":" in candidate:
        return None
    try:
        static_root = _STATIC_DIR.resolve()
        resolved = (static_root / candidate).resolve()
        if not resolved.is_relative_to(static_root) or not resolved.is_file():
            return None
        return f"/static/{resolved.relative_to(static_root).as_posix()}"
    except (OSError, ValueError):
        return None


def _stored_face_image_exists(image_path: str | None) -> bool:
    """Only expose a face thumbnail when its persisted static asset still exists."""
    return _normalize_static_image_url(image_path) is not None

async def upload_faces(file):
    if file.content_type not in {"image/jpeg", "image/png", "image/webp", "image/jpg"}:
        raise HTTPException(415, "Use a JPEG, PNG or WEBP image")
    data = await file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, "Maximum image size is 10 MB")
    if not data:
        raise HTTPException(400, "Image is empty")
    try:
        faces = await asyncio.to_thread(decode_faces, data)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(503, str(exc)) from exc
    if not faces:
        raise HTTPException(422, "No usable face detected; use a clearer, closer image")
    return faces

def choose_face(faces, index):
    if not faces:
        raise HTTPException(422, "No usable face detected; use a clearer, closer image")
    if index is not None:
        if not 0 <= index < len(faces):
            raise HTTPException(422, "Selected face index is out of range")
        return faces[index]
    # If no index provided, automatically select the most prominent face (largest area)
    return max(faces, key=lambda f: (f["bbox"][2] - f["bbox"][0]) * (f["bbox"][3] - f["bbox"][1]))

def record_read(record):
    return {"id": record.id, "name": record.name, "details": record.details,
            "image_path": record.image_path, "created_at": record.created_at,
            "embedding_dim": 512 if normalize_embedding(record.embedding) is not None else 0,
            "model_name": record.model_name}

@router.post("/faces")
async def detect_upload_faces(file: UploadFile = File(...)):
    faces = await upload_faces(file)
    def previews():
        output = []
        for index, face in enumerate(faces):
            ok, image = cv2.imencode(".jpg", face["crop"])
            output.append({"index": index, "bbox": face["bbox"], "preview": "data:image/jpeg;base64," + base64.b64encode(image).decode() if ok else ""})
        return output
    return await asyncio.to_thread(previews)

@router.post("/records", status_code=201)
async def register_person(name: str = Form(..., min_length=1, max_length=160), details: str = Form("", max_length=4000),
                          face_index: int | None = Form(None), file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    name = name.strip()
    if not name:
        raise HTTPException(422, "Name is required")
    face = choose_face(await upload_faces(file), face_index)
    rows = await db.stream(select(PersonRecord.id, PersonRecord.embedding).where(PersonRecord.model_name == settings.face_model))
    async for row in rows:
        stored = normalize_embedding(row.embedding)
        if stored is not None and float(stored @ face["embedding"]) > 0.98:
            raise HTTPException(409, f"This face is already registered as {row.id}")
    identity = f"PERSON-{uuid.uuid4().hex}"
    image_path = await asyncio.to_thread(save_face, face["crop"], identity)
    record = PersonRecord(id=identity, name=name, details=details, image_path=image_path,
                          embedding=json.dumps(face["embedding"].tolist()), model_name=settings.face_model)
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return record_read(record)

@router.get("/records")
async def list_records(skip: int = Query(0, ge=0), limit: int = Query(25, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    records = await db.scalars(select(PersonRecord).order_by(PersonRecord.created_at.desc(), PersonRecord.id).offset(skip).limit(limit))
    return [record_read(record) for record in records]

@router.get("/records/{identity}")
async def get_record(identity: str, db: AsyncSession = Depends(get_db)):
    record = await db.get(PersonRecord, identity)
    if record is None:
        raise HTTPException(404, "Person record not found")
    return record_read(record)

class PersonUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    details: str = Field(default="", max_length=4000)

@router.patch("/records/{identity}")
async def update_record(identity: str, payload: PersonUpdate, db: AsyncSession = Depends(get_db)):
    record = await db.get(PersonRecord, identity)
    if record is None:
        raise HTTPException(404, "Person record not found")
    if not payload.name.strip():
        raise HTTPException(422, "Name is required")
    record.name, record.details = payload.name.strip(), payload.details
    await db.commit()
    return record_read(record)

@router.delete("/records/{identity}", status_code=204)
async def delete_record(identity: str, db: AsyncSession = Depends(get_db)):
    record = await db.get(PersonRecord, identity)
    if record is None:
        raise HTTPException(404, "Person record not found")
    await db.delete(record)
    await db.commit()

@router.post("/match")
async def match_person(
    file: UploadFile = File(...),
    face_index: int | None = Form(None),
    threshold: float | None = Form(None),
    db: AsyncSession = Depends(get_db)
):
    started = time.perf_counter()
    face = choose_face(await upload_faces(file), face_index)
    match_thresh = threshold if (threshold is not None and 0.0 <= threshold <= 1.0) else settings.face_match_threshold
    matches, checked, malformed = [], 0, 0
    for model in (PersonRecord, FaceObservation):
        result = await db.stream_scalars(select(model).where(model.model_name == settings.face_model).execution_options(yield_per=250))
        async for record in result:
            stored = normalize_embedding(record.embedding)
            if stored is None:
                malformed += 1
                continue
            checked += 1
            similarity = float(stored @ face["embedding"])
            if similarity < match_thresh:
                continue
            registered = isinstance(record, PersonRecord)
            # Historic observations can outlive manually removed or migrated
            # thumbnail files. Do not return a broken image URL as a match.
            raw_path = record.image_path or ""
            image_path = _normalize_static_image_url(raw_path)
            if image_path is None:
                if not registered:
                    malformed += 1
                    continue
                image_path = ""
            matches.append({"id": record.id, "name": record.name if registered else "Observed face",
                            "details": record.details if registered else "", "trackingId": "",
                            "cameraId": "" if registered else record.camera_id,
                            "cameraName": "Registered person" if registered else record.camera_id,
                            "location": "", "sector": "", "confidence": min(1.0, max(0.0, similarity)),
                            "matchType": "EXACT" if similarity >= 0.75 else ("LIKELY" if similarity >= 0.60 else "POSSIBLE"),
                            "timestamp": (record.created_at if registered else record.captured_at).isoformat(),
                            "snapshotUrl": image_path})
            matches.sort(key=lambda row: row["confidence"], reverse=True)
            del matches[50:]
    return {
        "success": True,
        "query_embedding": face["embedding"].tolist(),
        "matches": matches,
        "total_checked": checked,
        "malformed_skipped": malformed,
        "match_threshold": match_thresh,
        "embedding_dim": 512,
        "processing_time_ms": round((time.perf_counter()-started)*1000, 1)
    }

@router.get("/recent-detections")
async def recent_detections(limit: int = Query(50, ge=1, le=100), db: AsyncSession = Depends(get_db)):
    rows = await db.scalars(select(DetectionEvent).where(DetectionEvent.label.ilike("%person%")).order_by(DetectionEvent.captured_at.desc()).limit(limit))
    return [{"id": row.id, "camera_id": row.camera_id, "track_id": row.track_id, "confidence": row.confidence, "captured_at": row.captured_at.isoformat()} for row in rows]
