import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
"""
Helper to test multipart/form-data upload to /persons/match
"""
import urllib.request
import mimetypes
import uuid
import cv2
import numpy as np

def test_face_match_upload():
    url = "http://127.0.0.1:8000/persons/match"
    
    # Create a synthetic face-like test image
    img = np.zeros((300, 300, 3), dtype=np.uint8)
    img[:] = (200, 200, 200) # light background
    # Draw simple face oval
    cv2.ellipse(img, (150, 150), (70, 90), 0, 0, 360, (140, 170, 220), -1)
    # Eyes
    cv2.circle(img, (125, 130), 8, (50, 50, 50), -1)
    cv2.circle(img, (175, 130), 8, (50, 50, 50), -1)
    # Mouth
    cv2.ellipse(img, (150, 185), (25, 10), 0, 0, 180, (50, 50, 150), 3)
    
    ok, buf = cv2.imencode(".jpg", img)
    jpg_bytes = buf.tobytes()
    
    boundary = f"----WebKitFormBoundary{uuid.uuid4().hex}"
    
    body = bytearray()
    body.extend(f"--{boundary}\r\n".encode())
    body.extend(b'Content-Disposition: form-data; name="file"; filename="test_face.jpg"\r\n')
    body.extend(b"Content-Type: image/jpeg\r\n\r\n")
    body.extend(jpg_bytes)
    body.extend(f"\r\n--{boundary}--\r\n".encode())
    
    req = urllib.request.Request(url, data=bytes(body), headers={
        "Content-Type": f"multipart/form-data; boundary={boundary}"
    }, method="POST")
    
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = resp.read()
            print("Status:", resp.status)
            print("Response:", data.decode("utf-8"))
            return resp.status, data
    except urllib.error.HTTPError as e:
        print("HTTPError:", e.code, e.read().decode("utf-8"))
        return e.code, None

if __name__ == "__main__":
    test_face_match_upload()
