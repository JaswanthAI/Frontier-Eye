import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
"""Quick API verification script."""
import time
import urllib.request
import urllib.error
import json

time.sleep(2)

base = "http://127.0.0.1:8000"
endpoints = [
    "/health",
    "/cameras",
    "/cameras/CAM-001",
    "/cameras/count",
    "/alerts",
    "/reports/stats",
    "/camera/status",
]

print("=" * 60)
print("FRONTIER EYE API ENDPOINT VERIFICATION")
print("=" * 60)

all_pass = True
for ep in endpoints:
    url = base + ep
    try:
        r = urllib.request.urlopen(url, timeout=10)
        data = json.loads(r.read())
        status = "PASS"
        detail = ""
        if ep == "/health":
            detail = str(data)
        elif ep == "/cameras":
            detail = f"count={len(data)} cameras"
        elif ep == "/cameras/CAM-001":
            detail = f"status={data.get('status')}, people={data.get('detected_people')}, detections={len(data.get('detections', []))}"
        elif ep == "/cameras/count":
            detail = str(data)
        elif ep == "/alerts":
            detail = f"count={len(data)} alerts"
        elif ep == "/reports/stats":
            detail = str(data)
        elif ep == "/camera/status":
            detail = f"available={data.get('camera_available')}, model={data.get('active_model')}"
        print(f"[{status}] {ep}")
        if detail:
            print(f"         {detail}")
    except urllib.error.HTTPError as e:
        all_pass = False
        body = e.read().decode()[:200]
        print(f"[FAIL] {ep} -> HTTP {e.code}: {body}")
    except Exception as e:
        all_pass = False
        print(f"[FAIL] {ep}: {e}")

print("=" * 60)
print(f"Result: {'ALL PASS' if all_pass else 'SOME FAILED'}")
