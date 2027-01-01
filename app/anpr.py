"""Automatic Number Plate Recognition (ANPR) & License Plate Detection Pipeline.

Pipeline:
  Vehicle Detection -> Vehicle Bounding Box -> Number Plate Detection ->
  Plate Crop -> Image Preprocessing (CLAHE, Bilateral, Resize) ->
  OCR (EasyOCR) -> Text Cleaning -> Indian Format Validation -> ANPR Result
"""
import base64
import threading
import logging
import os
import re
import time
from typing import Any

import cv2
import numpy as np

logger = logging.getLogger(__name__)

# Standard Indian States and Union Territories codes
INDIAN_STATES = {
    "AP", "AR", "AS", "BR", "CG", "CH", "DD", "DN", "DL", "GA", "GJ", "HR", "HP", "JH",
    "JK", "KA", "KL", "LA", "LD", "MP", "MH", "MN", "ML", "MZ", "NL", "OD", "PY", "PB",
    "RJ", "SK", "TN", "TS", "TR", "UP", "UK", "WB", "AN"
}

INDIAN_STATE_NAMES = {
    "AP": "Andhra Pradesh", "AR": "Arunachal Pradesh", "AS": "Assam", "BR": "Bihar",
    "CG": "Chhattisgarh", "CH": "Chandigarh", "DD": "Daman and Diu", "DN": "Dadra & Nagar Haveli",
    "DL": "Delhi", "GA": "Goa", "GJ": "Gujarat", "HR": "Haryana", "HP": "Himachal Pradesh",
    "JH": "Jharkhand", "JK": "Jammu & Kashmir", "KA": "Karnataka", "KL": "Kerala",
    "LA": "Ladakh", "LD": "Lakshadweep", "MP": "Madhya Pradesh", "MH": "Maharashtra",
    "MN": "Manipur", "ML": "Meghalaya", "MZ": "Mizoram", "NL": "Nagaland", "OD": "Odisha",
    "PY": "Puducherry", "PB": "Punjab", "RJ": "Rajasthan", "SK": "Sikkim", "TN": "Tamil Nadu",
    "TS": "Telangana", "TR": "Tripura", "UP": "Uttar Pradesh", "UK": "Uttarakhand",
    "WB": "West Bengal", "AN": "Andaman & Nicobar"
}

# Standard Indian License Plate regex: e.g. TN01AB1234 or TN 01 AB 1234 or TN 73 AX 5
INDIAN_PLATE_PATTERN = re.compile(
    r"^([A-Z]{2})\s*([0-9]{1,2})\s*([A-Z]{0,3})\s*([0-9]{1,4})$"
)

# Bharat (BH) Series format: e.g. 22BH1234AA or 22BH5AA
BHARAT_SERIES_PATTERN = re.compile(
    r"^([0-9]{2})\s*(BH)\s*([0-9]{1,4})\s*([A-Z]{1,2})$"
)


class ANPRPipeline:
    """Dedicated Automatic Number Plate Recognition & Preprocessing Pipeline."""

    def __init__(self) -> None:
        self._reader = None
        self._init_lock = threading.Lock()
        self._process_lock = threading.Lock()
        self._reader_init_error: str | None = None
        self._init_attempted = False
        self._total_plates_detected: int = 0
        self._total_ocr_reads: int = 0
        self._last_detected_plate: str = ""
        self._last_ocr_conf: float = 0.0

    def _get_reader(self):
        with self._init_lock:
            return self._initialize_reader()

    def _initialize_reader(self):
        """Lazy loader for EasyOCR reader with automatic CUDA acceleration."""
        if self._reader is None and not self._init_attempted:
            self._init_attempted = True
            try:
                import easyocr
                try:
                    import torch
                    use_gpu = torch.cuda.is_available()
                except Exception:
                    use_gpu = False
                # Use CUDA GPU for high-speed ~12ms inference (or CPU fallback)
                self._reader = easyocr.Reader(['en'], gpu=use_gpu, verbose=False)
                logger.info("[ANPR] EasyOCR reader initialized successfully (GPU=%s).", use_gpu)
            except Exception as exc:
                self._reader_init_error = str(exc)
                logger.error("[ANPR] Failed to initialize EasyOCR: %s", exc)
        return self._reader

    @property
    def is_available(self) -> bool:
        return self._reader is not None

    @property
    def last_error(self) -> str | None:
        return self._reader_init_error

    @property
    def stats(self) -> dict[str, Any]:
        return {
            "total_plates_detected": self._total_plates_detected,
            "total_ocr_reads": self._total_ocr_reads,
            "last_detected_plate": self._last_detected_plate,
            "last_ocr_conf": round(self._last_ocr_conf, 2),
            "engine": "EasyOCR (English)",
            "available": self.is_available,
        }

    # -----------------------------------------------------------------------
    # Step 1: Number Plate Candidate Detection (within vehicle crop or frame)
    # -----------------------------------------------------------------------
    def detect_plate_candidate(
        self, vehicle_crop: np.ndarray
    ) -> tuple[np.ndarray | None, list[int] | None]:
        """
        Locates the license plate bounding box inside a vehicle crop using
        morphological filtering and contour aspect-ratio validation.
        
        Returns (plate_crop_bgr, [x1, y1, x2, y2]) relative to vehicle_crop.
        """
        vh, vw = vehicle_crop.shape[:2]
        if vh < 25 or vw < 45:
            return None, None

        # Plates are located in the lower 75% of vehicle bodies
        roi_y1 = int(vh * 0.20)
        roi = vehicle_crop[roi_y1:, :]
        roi_h, roi_w = roi.shape[:2]

        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY) if len(roi.shape) == 3 else roi
        # Sobel X highlights vertical character strokes
        sobelx = cv2.Sobel(gray, cv2.CV_8U, 1, 0, ksize=3)
        _, thresh = cv2.threshold(sobelx, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

        # Morphological close with horizontal rectangle to link characters into a plate block
        rect_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (17, 3))
        closed = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, rect_kernel)

        contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        best_box = None
        best_score = -1.0

        for cnt in contours:
            x, y, w, h = cv2.boundingRect(cnt)
            aspect = w / float(max(h, 1))
            area = w * h
            rel_area = area / float(roi_h * roi_w)

            # Indian plates aspect ratio typically 2.0 to 5.5, area between 0.8% and 35% of ROI
            if 1.8 <= aspect <= 6.0 and 0.008 <= rel_area <= 0.35 and w >= 35 and h >= 10:
                score = rel_area * aspect
                if score > best_score:
                    best_score = score
                    best_box = [x, y + roi_y1, x + w, y + roi_y1 + h]

        if best_box is not None:
            bx1, by1, bx2, by2 = best_box
            # Add safety margin
            mx1, my1 = max(0, bx1 - 4), max(0, by1 - 4)
            mx2, my2 = min(vw, bx2 + 4), min(vh, by2 + 4)
            plate_crop = vehicle_crop[my1:my2, mx1:mx2]
            return plate_crop, [mx1, my1, mx2, my2]

        return None, None

    # -----------------------------------------------------------------------
    # Step 2: Image Preprocessing (CLAHE, Bilateral Filter, Standardized Resize)
    # -----------------------------------------------------------------------
    def preprocess_plate(
        self, plate_img: np.ndarray
    ) -> tuple[np.ndarray, np.ndarray]:
        """
        Preprocesses a cropped license plate image for optimal OCR:
          1. Standardize height (64px) preserving aspect ratio
          2. Convert to Grayscale
          3. Apply CLAHE contrast enhancement
          4. Apply bilateral filter to eliminate sensor noise while keeping character edges crisp.
          
        Returns (resized_bgr, preprocessed_grayscale).
        """
        h, w = plate_img.shape[:2]
        target_h = 64
        scale = target_h / max(h, 1)
        target_w = max(int(w * scale), 64)
        resized = cv2.resize(plate_img, (target_w, target_h), interpolation=cv2.INTER_CUBIC)

        gray = cv2.cvtColor(resized, cv2.COLOR_BGR2GRAY) if len(resized.shape) == 3 else resized.copy()
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        contrast = clahe.apply(gray)
        # Moderate bilateral filtering preserving character edge sharpness
        filtered = cv2.bilateralFilter(contrast, 5, 35, 35)
        return resized, filtered

    # -----------------------------------------------------------------------
    # Step 3: Text Cleaning & Indian Registration Format Validation
    # -----------------------------------------------------------------------
    def clean_and_validate_plate(
        self, raw_text: str, ocr_conf: float
    ) -> tuple[str, float, str, bool, str]:
        """
        Validates and cleans OCR output against Indian registration formats.
        Handles standard Indian plates, single-digit/multi-digit series, and Bharat Series.
        
        Returns:
          (cleaned_text, adjusted_confidence, status, is_valid_indian_format, state_name)
          where status is in ['CONFIRMED', 'LOW CONFIDENCE', 'NOT READABLE']
        """
        cleaned = re.sub(r"[^A-Za-z0-9]", "", raw_text).upper()

        if len(cleaned) < 4:
            return "NOT READABLE", 0.0, "NOT READABLE", False, "Unknown"

        # 1. Direct match check against Standard Indian Pattern
        m_std = INDIAN_PLATE_PATTERN.match(cleaned)
        if m_std:
            state, rto, series, num = m_std.groups()
            formatted = f"{state}{rto}{series}{num}"
            is_valid_state = state in INDIAN_STATES
            state_name = INDIAN_STATE_NAMES.get(state, state)
            conf = min(1.0, ocr_conf * 1.05 if is_valid_state else ocr_conf)
            status = "CONFIRMED" if (is_valid_state and conf >= 0.50) else "LOW CONFIDENCE"
            return formatted, conf, status, is_valid_state, state_name

        # Direct match against Bharat Series (BH)
        m_bh = BHARAT_SERIES_PATTERN.match(cleaned)
        if m_bh:
            yr, bh, num, series = m_bh.groups()
            formatted = f"{yr}{bh}{num}{series}"
            conf = min(1.0, ocr_conf * 1.05)
            status = "CONFIRMED" if conf >= 0.50 else "LOW CONFIDENCE"
            return formatted, conf, status, True, "Bharat Series (Defence/Govt)"

        # 2. Intelligent character normalization for Indian plates
        sub_to_digit = {'O': '0', 'I': '1', 'L': '1', 'S': '5', 'B': '8', 'Z': '2', 'G': '6', 'A': '4'}
        sub_to_letter = {'0': 'O', '1': 'I', '5': 'S', '8': 'B', '2': 'Z', '4': 'A', '6': 'G', '7': 'T'}

        chars = list(cleaned)
        n = len(chars)

        # First 2 chars: State code -> letters
        if chars[0] in sub_to_letter:
            chars[0] = sub_to_letter[chars[0]]
        if chars[1] in sub_to_letter:
            chars[1] = sub_to_letter[chars[1]]

        # Tail characters: Indian plates must end in digits (e.g. TN73AXS -> S is 5)
        for i in range(n - 1, 1, -1):
            if chars[i] in sub_to_digit and chars[i].isalpha():
                chars[i] = sub_to_digit[chars[i]]
            elif chars[i].isdigit():
                pass
            else:
                break

        # RTO digits (char 2 and 3)
        if n > 2 and chars[2] in sub_to_digit:
            chars[2] = sub_to_digit[chars[2]]
        if n > 3 and chars[3] in sub_to_digit and (n == 4 or not chars[4].isalpha() or chars[3].isdigit()):
            chars[3] = sub_to_digit[chars[3]]

        candidate = "".join(chars)

        # Test candidate against Standard Pattern
        m_cand = INDIAN_PLATE_PATTERN.match(candidate)
        if m_cand:
            state, rto, series, num = m_cand.groups()
            formatted = f"{state}{rto}{series}{num}"
            is_valid_state = state in INDIAN_STATES
            state_name = INDIAN_STATE_NAMES.get(state, state)
            conf = min(1.0, ocr_conf * 1.05 if is_valid_state else ocr_conf)
            status = "CONFIRMED" if (is_valid_state and conf >= 0.50) else "LOW CONFIDENCE"
            return formatted, conf, status, is_valid_state, state_name

        # Test candidate against Bharat Series
        m_bh_cand = BHARAT_SERIES_PATTERN.match(candidate)
        if m_bh_cand:
            yr, bh, num, series = m_bh_cand.groups()
            formatted = f"{yr}{bh}{num}{series}"
            conf = min(1.0, ocr_conf * 1.05)
            status = "CONFIRMED" if conf >= 0.50 else "LOW CONFIDENCE"
            return formatted, conf, status, True, "Bharat Series (Defence/Govt)"

        # Fallback for partially readable / unstructured text
        if ocr_conf >= 0.60 and len(cleaned) >= 5:
            return candidate, ocr_conf, "LOW CONFIDENCE", False, "Unverified Format"

        return "NOT READABLE", ocr_conf, "NOT READABLE", False, "Unknown"

    # -----------------------------------------------------------------------
    # Step 4: Full Pipeline Execution on a Vehicle Frame/Crop
    # -----------------------------------------------------------------------
    def process_vehicle_crop(self, *args, **kwargs):
        with self._process_lock:
            return self._process_vehicle_crop(*args, **kwargs)

    def _process_vehicle_crop(
        self, vehicle_crop: np.ndarray, vehicle_conf: float = 0.0
    ) -> dict[str, Any]:
        """
        Executes the end-to-end ANPR pipeline on a single vehicle crop:
          1. Detect Plate Candidate -> 2. Preprocess -> 3. OCR -> 4. Validate
        """
        t0 = time.time()
        reader = self._get_reader()

        if reader is None:
            return {
                "vehicle_detected": True,
                "vehicle_confidence": vehicle_conf,
                "plate_detected": False,
                "plate_bbox": None,
                "plate_text": "NOT READABLE",
                "ocr_confidence": 0.0,
                "status": "ERROR: OCR engine not loaded",
                "is_valid_indian_format": False,
                "plate_crop_b64": "",
                "preproc_crop_b64": "",
                "processing_time_ms": 0.0,
            }

        # Step 1: Detect plate within vehicle
        plate_crop, plate_box = self.detect_plate_candidate(vehicle_crop)

        if plate_crop is None or plate_crop.size == 0:
            # Fallback: if vehicle crop itself is small or plate covers most of it,
            # attempt direct text detection on the lower region
            vh, vw = vehicle_crop.shape[:2]
            lower_region = vehicle_crop[int(vh * 0.3):, :]
            plate_crop, plate_box = lower_region, [0, int(vh * 0.3), vw, vh]

        # Step 2: Preprocess plate crop
        resized_plate, preproc_gray = self.preprocess_plate(plate_crop)

        # Convert images to base64 for UI test inspection
        def to_b64(img: np.ndarray) -> str:
            ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
            if ok:
                return f"data:image/jpeg;base64,{base64.b64encode(buf).decode('utf-8')}"
            return ""

        plate_b64 = to_b64(resized_plate)
        preproc_b64 = to_b64(preproc_gray)

        # Step 3: Run OCR on both preprocessed and raw grayscale
        try:
            results = reader.readtext(preproc_gray)
            if not results:
                # Retry on resized BGR
                results = reader.readtext(resized_plate)
        except Exception as exc:
            logger.warning("[ANPR] OCR execution failed: %s", exc)
            results = []

        dt_ms = (time.time() - t0) * 1000.0

        if not results:
            return {
                "vehicle_detected": True,
                "vehicle_confidence": vehicle_conf,
                "plate_detected": plate_box is not None,
                "plate_bbox": plate_box,
                "plate_text": "NOT READABLE",
                "ocr_confidence": 0.0,
                "status": "NOT READABLE",
                "is_valid_indian_format": False,
                "state_name": "Unknown",
                "plate_crop_b64": plate_b64,
                "preproc_crop_b64": preproc_b64,
                "processing_time_ms": round(dt_ms, 1),
            }

        # Select highest confidence detection
        best_item = max(results, key=lambda r: float(r[2]))
        raw_text = str(best_item[1])
        ocr_conf = float(best_item[2])

        # Step 4: Clean and Validate Indian Format
        cleaned, adj_conf, status, is_valid, state_name = self.clean_and_validate_plate(raw_text, ocr_conf)

        if status == "CONFIRMED":
            self._total_plates_detected += 1
            self._total_ocr_reads += 1
            self._last_detected_plate = cleaned
            self._last_ocr_conf = adj_conf

        return {
            "vehicle_detected": True,
            "vehicle_confidence": vehicle_conf,
            "plate_detected": True,
            "plate_bbox": plate_box,
            "plate_text": cleaned,
            "ocr_confidence": round(adj_conf, 3),
            "status": status,
            "is_valid_indian_format": is_valid,
            "state_name": state_name,
            "raw_text": raw_text,
            "plate_crop_b64": plate_b64,
            "preproc_crop_b64": preproc_b64,
            "processing_time_ms": round(dt_ms, 1),
        }


# Singleton ANPR pipeline instance
anpr_pipeline = ANPRPipeline()
