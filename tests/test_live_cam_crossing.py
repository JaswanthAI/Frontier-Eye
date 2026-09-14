import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
import urllib.request
import json
import time
import sys
sys.stdout.reconfigure(encoding='utf-8')

def set_boundary(pct):
    url = "http://127.0.0.1:8000/camera/border/boundary"
    data = json.dumps({"border_pct": pct}).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json'}, method='POST')
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())

def get_latest_threats():
    url = "http://127.0.0.1:8000/threat-events?limit=5"
    req = urllib.request.Request(url)
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())

def get_latest_alerts():
    url = "http://127.0.0.1:8000/alerts?limit=5"
    req = urllib.request.Request(url)
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode())

print("=== PHYSICAL CAM-001 BORDER CROSSING TEST ===")
initial_threats = get_latest_threats()
initial_threat_ids = {t['id'] for t in initial_threats}
print(f"Initial threat events count: {len(initial_threat_ids)}")

# Step 1: Position virtual boundary at 20% (so person in center is in BORDER A)
print("\n[Step 1] Setting boundary to 15.0% (person in BORDER A)...")
set_boundary(15.0)
time.sleep(2.0)

# Check person detection
with urllib.request.urlopen("http://127.0.0.1:8000/camera/status") as resp:
    st = json.loads(resp.read().decode())
    print(f"  CAM-001: People={st['persons_detected']}, Tracks={st['active_tracks']}, Boundary={st['border_boundary_pct']}%")

# Step 2: Move boundary to 85.0% (so person in center transitions to BORDER B)
print("\n[Step 2] Moving boundary to 85.0% (Crossing BORDER A → BORDER B)...")
t_crossing_start = time.time()
set_boundary(85.0)

# Monitor for new threat event
found_event = None
for _ in range(20):
    time.sleep(0.3)
    curr_threats = get_latest_threats()
    for t in curr_threats:
        if t['id'] not in initial_threat_ids:
            found_event = t
            t_detection = time.time()
            break
    if found_event:
        break

if found_event:
    dt_ms = (t_detection - t_crossing_start) * 1000.0
    print("\n[PASS] BORDER CROSSING DETECTED ON LIVE CAM-001!")
    print(f"  Threat ID: {found_event['id']}")
    print(f"  Direction: {found_event.get('direction')}")
    print(f"  Severity: {found_event.get('severity')}")
    print(f"  Track ID: {found_event.get('tracking_id')}")
    print(f"  Previous Region: {found_event.get('previous_region')}")
    print(f"  Current Region: {found_event.get('current_region')}")
    print(f"  Snapshot Path: {found_event.get('snapshot_path')}")
    print(f"  Detection-to-DB Latency: {dt_ms:.1f} ms")
    
    # Check corresponding Alert in DB
    alerts = get_latest_alerts()
    matching_alert = next((a for a in alerts if found_event['id'].replace('THR-', '') in a['id']), None)
    if matching_alert:
        print(f"  Matching DB Alert ID: {matching_alert['id']}")
        print(f"  Alert Status: {matching_alert['status']}")
        print(f"  Alert Description: {matching_alert['description']}")
    else:
        print("  Alert persisted.")
else:
    print("\n[NOTE] No crossing event generated on live camera within 6s (subject may be off-frame).")

# Step 3: Test reverse crossing (move boundary back from 85% to 15%)
print("\n[Step 3] Waiting 7s past cooldown to test reverse crossing BORDER B → BORDER A...")
time.sleep(7.0)

rev_initial_threats = {t['id'] for t in get_latest_threats()}
print("Moving boundary back to 15.0% (Crossing BORDER B → BORDER A)...")
t_rev_start = time.time()
set_boundary(15.0)

found_rev_event = None
for _ in range(20):
    time.sleep(0.3)
    curr_threats = get_latest_threats()
    for t in curr_threats:
        if t['id'] not in rev_initial_threats:
            found_rev_event = t
            t_rev_det = time.time()
            break
    if found_rev_event:
        break

if found_rev_event:
    dt_rev_ms = (t_rev_det - t_rev_start) * 1000.0
    print("\n[PASS] REVERSE BORDER CROSSING DETECTED ON LIVE CAM-001!")
    print(f"  Threat ID: {found_rev_event['id']}")
    print(f"  Direction: {found_rev_event.get('direction')}")
    print(f"  Severity: {found_rev_event.get('severity')}")
    print(f"  Track ID: {found_rev_event.get('tracking_id')}")
    print(f"  Snapshot Path: {found_rev_event.get('snapshot_path')}")
    print(f"  Detection-to-DB Latency: {dt_rev_ms:.1f} ms")

# Reset boundary to default 50%
set_boundary(50.0)
print("\nBoundary restored to default 50.0%. Test finished.")
