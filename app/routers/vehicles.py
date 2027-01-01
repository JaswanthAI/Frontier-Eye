"""Vehicles, ANPR records, suspect vehicle management, and ANPR Test Mode."""
import base64
import logging
import asyncio
logger = logging.getLogger(__name__)
import os
import tempfile
import time
import uuid
import re
from datetime import datetime, timezone
from typing import Any

import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
import numpy as np
from sqlalchemy import select, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import VehicleRecord, SuspectVehicle
from ..schemas import VehicleRecordRead, SuspectVehicleCreate, SuspectVehicleRead, SuspectVehicleUpdate
from ..vision import vision_worker
from ..anpr import anpr_pipeline

router = APIRouter(prefix="/vehicles", tags=["vehicles"])


# ---------------------------------------------------------------------------
# Dedicated ANPR Test Mode Endpoint
# ---------------------------------------------------------------------------

@router.post("/anpr/test")
async def test_anpr(
    source: str = Form(default="camera"),  # camera | upload
    file: UploadFile | None = File(default=None),
    db: AsyncSession = Depends(get_db),
):
    """
    ANPR Test Mode:
      Executes the complete pipeline:
        Vehicle Detection -> Vehicle Bounding Box -> Number Plate Detection ->
        Plate Crop -> Preprocessing (CLAHE/Bilateral) -> OCR -> Text Cleaning ->
        Indian Format Validation -> ANPR Result.
    Supports:
      A. Live Camera 1 (CAM-001)
      B. Uploaded image (JPEG, PNG, WEBP)
      C. Uploaded video (extracts first clear frame with vehicle/plate)
    """
    t0 = time.time()
    frame: np.ndarray | None = None

    if source == "camera":
        with vision_worker._frame_lock:
            if vision_worker._latest_raw_frame is not None:
                frame = vision_worker._latest_raw_frame.copy()
        if frame is None:
            raise HTTPException(
                status_code=503,
                detail="Camera 1 live frame is unavailable. Ensure webcam is connected.",
            )
    elif file is not None:
        content = await file.read(25 * 1024 * 1024 + 1)
        if len(content) > 25 * 1024 * 1024:
            raise HTTPException(413, "Upload exceeds 25 MB")
        filename = (file.filename or "").lower()

        if any(filename.endswith(ext) for ext in [".mp4", ".avi", ".mov", ".mkv"]):
            # Extract frame from uploaded video
            with tempfile.NamedTemporaryFile(suffix=os.path.splitext(filename)[1], delete=False) as tmp:
                tmp.write(content)
                tmp_path = tmp.name
            try:
                vcap = cv2.VideoCapture(tmp_path)
                ok, vframe = vcap.read()
                vcap.release()
                if ok and vframe is not None:
                    frame = vframe
            finally:
                if os.path.exists(tmp_path):
                    os.unlink(tmp_path)
        else:
            # Decode image
            nparr = np.frombuffer(content, np.uint8)
            frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if frame is None:
            raise HTTPException(status_code=400, detail="Could not decode uploaded media file.")
    else:
        raise HTTPException(
            status_code=400, detail="Invalid request: specify source='camera' or upload an image/video file."
        )

    payload = await asyncio.to_thread(_run_anpr_test, frame, source, t0)

    # OCR commonly omits spaces or hyphens.  Compare canonical plates so the
    # test screen reports the same real watchlist decision as live ANPR.
    canonical_plate = _canonical_plate(payload["ocr"]["text"])
    watchlist = {"matched": False, "canonical_plate": canonical_plate or None}
    if canonical_plate and payload["ocr"]["is_valid_indian_format"]:
        suspects = await db.scalars(
            select(SuspectVehicle).where(SuspectVehicle.status == "ACTIVE")
        )
        for suspect in suspects:
            if _canonical_plate(suspect.plate_number) == canonical_plate:
                watchlist = {
                    "matched": True,
                    "canonical_plate": canonical_plate,
                    "suspect_id": suspect.id,
                    "plate_number": suspect.plate_number,
                    "severity": suspect.severity,
                    "description": suspect.description,
                }
                break
    payload["watchlist"] = watchlist
    return payload


def _canonical_plate(value: str | None) -> str:
    return re.sub(r"[^A-Z0-9]", "", (value or "").upper())


def _run_anpr_test(frame, source, t0):
    fh, fw = frame.shape[:2]

    # Step 1: Detect Vehicles using trained model (VisDrone / DAWN)
    model = vision_worker._pretrained_model or vision_worker._visdrone_model or vision_worker._dawn_model
    vehicle_detected = False
    vehicle_bbox: list[int] | None = None
    vehicle_conf: float = 0.0

    if model is not None:
        try:
            res = model(frame, conf=0.25, verbose=False)
            for r in res:
                if r.boxes is not None and len(r.boxes) > 0:
                    cls_arr = r.boxes.cls.cpu().numpy().astype(int)
                    conf_arr = r.boxes.conf.cpu().numpy()
                    xyxy_arr = r.boxes.xyxy.cpu().numpy().astype(int)

                    # Find vehicle with highest confidence
                    for i in range(len(cls_arr)):
                        lbl = str(model.names.get(cls_arr[i], "")).lower()
                        # Class 1 in VisDrone is vehicle, or COCO vehicle classes
                        if cls_arr[i] == 1 or lbl in {"vehicle", "car", "truck", "bus", "motorcycle"}:
                            if conf_arr[i] > vehicle_conf:
                                vehicle_conf = float(conf_arr[i])
                                vehicle_bbox = xyxy_arr[i].tolist()
                                vehicle_detected = True
        except Exception as exc:
            logger.warning("[ANPR Test] Vehicle model inference failed: %s", exc)

    # If full frame provided and no vehicle box found, check if whole frame is a vehicle or plate
    if not vehicle_detected or vehicle_bbox is None:
        # Check if the uploaded image itself is a vehicle crop
        vehicle_crop = frame
        vehicle_detected = False
        vehicle_conf = 0.0
        vehicle_bbox = [0, 0, fw, fh]
    else:
        vx1, vy1, vx2, vy2 = vehicle_bbox
        vx1, vy1 = max(0, vx1), max(0, vy1)
        vx2, vy2 = min(fw, vx2), min(fh, vy2)
        vehicle_crop = frame[vy1:vy2, vx1:vx2]

    # Step 2 to 5: Run ANPR Pipeline (detect plate, crop, preprocess, OCR, validate)
    anpr_result = anpr_pipeline.process_vehicle_crop(vehicle_crop, vehicle_conf)

    # Annotate frame with vehicle box and plate box for visual verification
    annotated_frame = frame.copy()
    if vehicle_bbox:
        cv2.rectangle(
            annotated_frame,
            (vehicle_bbox[0], vehicle_bbox[1]),
            (vehicle_bbox[2], vehicle_bbox[3]),
            (0, 140, 255),
            2,
        )
        cv2.putText(
            annotated_frame,
            f"VEHICLE {vehicle_conf:.0%}",
            (vehicle_bbox[0], max(20, vehicle_bbox[1] - 8)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.5,
            (0, 140, 255),
            2,
        )

    p_box = anpr_result.get("plate_bbox")
    if p_box and vehicle_bbox:
        # Map plate box back to full frame coordinates
        gx1 = vehicle_bbox[0] + p_box[0]
        gy1 = vehicle_bbox[1] + p_box[1]
        gx2 = vehicle_bbox[0] + p_box[2]
        gy2 = vehicle_bbox[1] + p_box[3]
        cv2.rectangle(annotated_frame, (gx1, gy1), (gx2, gy2), (0, 255, 0), 2)
        plate_txt = anpr_result.get("plate_text", "")
        if plate_txt and plate_txt != "NOT READABLE":
            cv2.putText(
                annotated_frame,
                f"PLATE: {plate_txt}",
                (gx1, min(fh - 10, gy2 + 20)),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (0, 255, 0),
                2,
            )

    # Encode annotated frame to Base64
    ok, buf = cv2.imencode(".jpg", annotated_frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
    frame_b64 = f"data:image/jpeg;base64,{base64.b64encode(buf).decode('utf-8')}" if ok else ""

    total_time_ms = round((time.time() - t0) * 1000.0, 1)

    return {
        "success": True,
        "source": source,
        "vehicle": {
            "detected": vehicle_detected,
            "confidence": round(vehicle_conf, 2),
            "bbox": vehicle_bbox,
        },
        "plate": {
            "detected": anpr_result.get("plate_detected", False),
            "bbox": anpr_result.get("plate_bbox"),
            "crop_base64": anpr_result.get("plate_crop_b64", ""),
            "preprocessed_base64": anpr_result.get("preproc_crop_b64", ""),
        },
        "ocr": {
            "text": anpr_result.get("plate_text", "NOT READABLE"),
            "confidence": anpr_result.get("ocr_confidence", 0.0),
            "status": anpr_result.get("status", "NOT READABLE"),
            "is_valid_indian_format": anpr_result.get("is_valid_indian_format", False),
            "state_name": anpr_result.get("state_name", "Unknown"),
            "raw_ocr": anpr_result.get("raw_text", ""),
        },
        "annotated_frame_base64": frame_b64,
        "processing_time_ms": total_time_ms,
    }


# ---------------------------------------------------------------------------
# Vehicle Records (detected vehicles)
# ---------------------------------------------------------------------------

@router.get("/records", response_model=list[VehicleRecordRead])
async def list_vehicle_records(
    camera_id: str | None = Query(default=None),
    plate_number: str | None = Query(default=None),
    vehicle_type: str | None = Query(default=None),
    is_suspect: bool | None = Query(default=None),
    sector: str | None = Query(default=None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(VehicleRecord).order_by(VehicleRecord.detected_at.desc())
    if camera_id:
        stmt = stmt.where(VehicleRecord.camera_id == camera_id)
    if plate_number:
        stmt = stmt.where(VehicleRecord.plate_number.ilike(f"%{plate_number}%"))
    if vehicle_type:
        stmt = stmt.where(VehicleRecord.vehicle_type.ilike(f"%{vehicle_type}%"))
    if is_suspect is not None:
        stmt = stmt.where(VehicleRecord.is_suspect == is_suspect)
    if sector:
        stmt = stmt.where(VehicleRecord.sector.ilike(f"%{sector}%"))
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)


@router.get("/records/{vehicle_id}", response_model=VehicleRecordRead)
async def get_vehicle_record(vehicle_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(VehicleRecord, vehicle_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Vehicle record not found")
    return item


# ---------------------------------------------------------------------------
# ANPR Records (plate-detected vehicles only)
# ---------------------------------------------------------------------------

@router.get("/anpr", response_model=list[VehicleRecordRead])
async def list_anpr_records(
    plate_number: str | None = Query(default=None),
    camera_id: str | None = Query(default=None),
    is_suspect: bool | None = Query(default=None),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(VehicleRecord)
        .where(VehicleRecord.plate_number != "")
        .where(VehicleRecord.plate_number != "NOT READABLE")
        .order_by(VehicleRecord.detected_at.desc())
    )
    if plate_number:
        stmt = stmt.where(VehicleRecord.plate_number.ilike(f"%{plate_number}%"))
    if camera_id:
        stmt = stmt.where(VehicleRecord.camera_id == camera_id)
    if is_suspect is not None:
        stmt = stmt.where(VehicleRecord.is_suspect == is_suspect)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)


# ---------------------------------------------------------------------------
# Suspect Vehicle Database
# ---------------------------------------------------------------------------

@router.get("/suspects", response_model=list[SuspectVehicleRead])
async def list_suspect_vehicles(
    plate_number: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    skip: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(SuspectVehicle).order_by(SuspectVehicle.created_at.desc())
    if plate_number:
        stmt = stmt.where(SuspectVehicle.plate_number.ilike(f"%{plate_number}%"))
    if severity:
        stmt = stmt.where(SuspectVehicle.severity == severity)
    if status_filter:
        stmt = stmt.where(SuspectVehicle.status == status_filter)
    result = await db.scalars(stmt.offset(skip).limit(limit))
    return list(result)


@router.get("/suspects/{suspect_id}", response_model=SuspectVehicleRead)
async def get_suspect_vehicle(suspect_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(SuspectVehicle, suspect_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Suspect vehicle not found")
    return item


@router.post("/suspects", response_model=SuspectVehicleRead, status_code=status.HTTP_201_CREATED)
async def create_suspect_vehicle(payload: SuspectVehicleCreate, db: AsyncSession = Depends(get_db)):
    existing = await db.scalars(
        select(SuspectVehicle).where(SuspectVehicle.plate_number == payload.plate_number.upper())
    )
    if existing.first():
        raise HTTPException(status_code=409, detail="Plate number already in suspect database")
    data = payload.model_dump()
    data["plate_number"] = data["plate_number"].upper()
    if not data.get("id"):
        data["id"] = f"SUS-{uuid.uuid4().hex[:8].upper()}"
    item = SuspectVehicle(**data)
    db.add(item)
    await db.commit()
    await db.refresh(item)
    return item


@router.patch("/suspects/{suspect_id}", response_model=SuspectVehicleRead)
async def update_suspect_vehicle(
    suspect_id: str, payload: SuspectVehicleUpdate, db: AsyncSession = Depends(get_db)
):
    item = await db.get(SuspectVehicle, suspect_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Suspect vehicle not found")
    for key, value in payload.model_dump(exclude_unset=True).items():
        if key == "plate_number" and value:
            value = value.upper()
        setattr(item, key, value)
    await db.commit()
    await db.refresh(item)
    return item


@router.delete("/suspects/{suspect_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_suspect_vehicle(suspect_id: str, db: AsyncSession = Depends(get_db)):
    item = await db.get(SuspectVehicle, suspect_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Suspect vehicle not found")
    await db.delete(item)
    await db.commit()


# ---------------------------------------------------------------------------
# Stats endpoint
# ---------------------------------------------------------------------------

@router.get("/stats")
async def vehicle_stats(db: AsyncSession = Depends(get_db)):
    total_vehicles = await db.scalar(select(func.count()).select_from(VehicleRecord)) or 0
    suspect_hits = await db.scalar(
        select(func.count()).select_from(VehicleRecord).where(VehicleRecord.is_suspect == True)
    ) or 0
    anpr_reads = await db.scalar(
        select(func.count())
        .select_from(VehicleRecord)
        .where(VehicleRecord.plate_number != "")
        .where(VehicleRecord.plate_number != "NOT READABLE")
    ) or 0
    total_suspects_db = await db.scalar(select(func.count()).select_from(SuspectVehicle)) or 0
    return {
        "total_vehicles_detected": total_vehicles,
        "suspect_vehicle_hits": suspect_hits,
        "anpr_reads": anpr_reads,
        "suspect_vehicles_in_database": total_suspects_db,
    }
