import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
"""
Exhaustive ANPR Pipeline Test
Generates a realistic vehicle crop containing an Indian license plate, runs it through:
- Plate candidate detection & Preprocessing (CLAHE + Bilateral)
- EasyOCR character extraction
- Regex Indian format validation
- Database lookup in suspect_vehicles table
"""
import time
import cv2
import numpy as np
import json
import sqlite3
from app.anpr import anpr_pipeline

def test_full_anpr():
    print("======================================================================")
    print("TESTING FULL ANPR / EASYOCR PIPELINE WITH INDIAN LICENSE PLATE")
    print("======================================================================")
    
    # 1. Create realistic vehicle crop with Indian plate on bumper
    # Vehicle body: 240x400
    vh, vw = 240, 400
    vehicle_crop = np.ones((vh, vw, 3), dtype=np.uint8) * 80  # dark grey car bumper
    
    # Plate rectangle: 60x240 located in lower half
    px1, py1, px2, py2 = 80, 140, 320, 200
    vehicle_crop[py1:py2, px1:px2] = 245 # white plate background
    cv2.rectangle(vehicle_crop, (px1, py1), (px2, py2), (10, 10, 10), 3) # plate border
    
    # Blue IND strip
    cv2.rectangle(vehicle_crop, (px1+2, py1+2), (px1+30, py2-2), (180, 50, 0), -1)
    cv2.putText(vehicle_crop, "IND", (px1+4, py1+36), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (255, 255, 255), 1)
    
    # Text: "DL 01 AB 1234"
    cv2.putText(vehicle_crop, "DL 01 AB 1234", (px1+40, py1+42), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (10, 10, 10), 2, cv2.LINE_AA)
    
    # Slight blur
    vehicle_crop = cv2.GaussianBlur(vehicle_crop, (3, 3), 0)
    
    # 2. Run end-to-end ANPR
    t0 = time.perf_counter()
    result = anpr_pipeline.process_vehicle_crop(vehicle_crop, vehicle_conf=0.92)
    total_lat = (time.perf_counter() - t0) * 1000.0
    
    print(f"ANPR Result:")
    print(f"  Plate Detected         : {result.get('plate_detected')}")
    print(f"  Plate BBox (in vehicle): {result.get('plate_bbox')}")
    print(f"  Plate Text             : {result.get('plate_text')}")
    print(f"  OCR Confidence         : {result.get('ocr_confidence') * 100:.1f}%")
    print(f"  Status                 : {result.get('status')}")
    print(f"  Indian Format Validated: {result.get('is_valid_indian_format')}")
    print(f"  Processing Time        : {result.get('processing_time_ms'):.2f} ms")
    print(f"  Total Roundtrip Latency: {total_lat:.2f} ms")
    
    # 3. Check suspect database
    plate = result.get('plate_text')
    conn = sqlite3.connect("surveillance.db")
    c = conn.cursor()
    c.execute("SELECT id, plate_number, vehicle_type, severity, notes FROM suspect_vehicles WHERE plate_number = ?", (plate,))
    suspect = c.fetchone()
    conn.close()
    
    print(f"\nSuspect Database Cross-Reference:")
    if suspect:
        print(f"  [ALERT] MATCHED SUSPECT: {suspect[0]} | Plate: {suspect[1]} | Severity: {suspect[3]} | Notes: {suspect[4]}")
    else:
        print(f"  [INFO] Vehicle '{plate}' is clear (no active watchlist flag)")
        
    print("======================================================================")
    
    with open("anpr_test_result.json", "w", encoding="utf-8") as f:
        # omit raw b64 to keep json clean
        clean_res = {k: v for k, v in result.items() if not k.endswith("_b64")}
        clean_res["total_lat_ms"] = total_lat
        clean_res["suspect_match"] = suspect is not None
        json.dump(clean_res, f, indent=2)

if __name__ == "__main__":
    test_full_anpr()
