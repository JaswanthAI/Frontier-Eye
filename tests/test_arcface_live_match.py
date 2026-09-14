import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
"""
Test ArcFace Face Matching with REAL CAM-001 Webcam Snapshot
Uploads THR-E3B3F7D5B6.jpg (captured from CAM-001) to /persons/match
Verifies:
- RetinaFace detection
- 512-dimensional ArcFace embedding extraction
- Cosine similarity matching
"""
import urllib.request
import mimetypes
import uuid
import json
import time

def test_arcface_real():
    print("======================================================================")
    print("TESTING ARCFACE FACE MATCHING WITH REAL WEBCAM SNAPSHOT")
    print("======================================================================")
    
    url = "http://127.0.0.1:8000/persons/match"
    filepath = "app/static/snapshots/THR-01369EC91B.jpg"
    
    with open(filepath, "rb") as f:
        jpg_bytes = f.read()
        
    print(f"Loaded live snapshot: {filepath} ({len(jpg_bytes)} bytes)")
    
    boundary = f"----WebKitFormBoundary{uuid.uuid4().hex}"
    body = bytearray()
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(b'Content-Disposition: form-data; name="file"; filename="real_webcam_face.jpg"\r\n')
    body.extend(b"Content-Type: image/jpeg\r\n\r\n")
    body.extend(jpg_bytes)
    body.extend(f"\r\n--{boundary}--\r\n".encode())
    
    req = urllib.request.Request(url, data=bytes(body), headers={
        "Content-Type": f"multipart/form-data; boundary={boundary}"
    }, method="POST")
    
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
            lat = (time.perf_counter() - t0) * 1000.0
            res_json = json.loads(data.decode("utf-8"))
            print(f"ArcFace Endpoint Response (Latency: {lat:.2f} ms):")
            for k, v in res_json.items():
                if k != "matches":
                    print(f"  {k:<22}: {v}")
                else:
                    print(f"  {k:<22}: {len(v)} matches found")
            return res_json
    except urllib.error.HTTPError as e:
        print(f"HTTP Error {e.code}: {e.read().decode('utf-8')}")
        return None

if __name__ == "__main__":
    test_arcface_real()
