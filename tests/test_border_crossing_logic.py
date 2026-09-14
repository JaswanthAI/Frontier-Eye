import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
import asyncio
import numpy as np
import time
import sys
sys.stdout.reconfigure(encoding='utf-8')
from app.border_tracker import BorderRegionTracker, persist_threat_event
from app.database import init_db, AsyncSessionLocal
from app.models import ThreatEvent, Alert
from sqlalchemy import select

async def run_test():
    await init_db()
    
    tracker = BorderRegionTracker("CAM-001", border_pct=50.0)
    tracker.reset()
    
    frame_h, frame_w = 720, 1280
    border_y = frame_h * 0.5  # 360
    blank_frame = np.zeros((frame_h, frame_w, 3), dtype=np.uint8)
    
    # Step 1: Object 70 starts in BORDER A (y = 500, which is > 360)
    det_a1 = [{"bbox": [600, 480, 680, 520], "category": "person", "confidence": 0.92, "track_id": 70, "label": "person"}]
    events1 = tracker.process_detections(det_a1, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    print(f"Step 1 (Border A entry): {len(events1)} events (Expected: 0)")
    assert len(events1) == 0, "Initial entry into Border A should not trigger a crossing event"
    
    # Step 2: Object 70 still in BORDER A (y = 480)
    det_a2 = [{"bbox": [600, 460, 680, 500], "category": "person", "confidence": 0.93, "track_id": 70, "label": "person"}]
    events2 = tracker.process_detections(det_a2, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    print(f"Step 2 (Border A steady): {len(events2)} events (Expected: 0)")
    assert len(events2) == 0
    
    # Step 3: Object 70 crosses into BORDER B (y = 200, which is < 360) - Frame 1
    det_b1 = [{"bbox": [600, 180, 680, 220], "category": "person", "confidence": 0.94, "track_id": 70, "label": "person"}]
    events3 = tracker.process_detections(det_b1, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    
    # Step 4: Object 70 confirmed in BORDER B (Frame 2 - satisfies 2-frame debounce)
    det_b2 = [{"bbox": [600, 170, 680, 210], "category": "person", "confidence": 0.94, "track_id": 70, "label": "person"}]
    events4 = tracker.process_detections(det_b2, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    
    crossing_events = events3 + events4
    print(f"Step 3-4 (Border A -> B crossing): {len(crossing_events)} events (Expected: 1)")
    assert len(crossing_events) == 1, f"Expected 1 crossing event, got {len(crossing_events)}"
    
    evt_a_to_b = crossing_events[0]
    print(f"  [A->B] Event ID: {evt_a_to_b['id']}")
    print(f"  [A->B] Direction: {evt_a_to_b['direction']}")
    print(f"  [A->B] Severity: {evt_a_to_b['severity']}")
    print(f"  [A->B] Snapshot: {evt_a_to_b['snapshot_path']}")
    assert evt_a_to_b['direction'] == 'BORDER A → BORDER B'
    assert evt_a_to_b['severity'] == 'HIGH'
    
    # Persist to DB and verify
    await persist_threat_event(evt_a_to_b)
    
    async with AsyncSessionLocal() as session:
        te = await session.get(ThreatEvent, evt_a_to_b['id'])
        assert te is not None, "ThreatEvent record should exist in DB"
        alt = await session.get(Alert, f"ALT-{evt_a_to_b['id'].replace('THR-', '')}")
        assert alt is not None, "Alert record should exist in DB"
        print("  [DB Verification] ThreatEvent & Alert successfully persisted in DB!")

    # Step 5: Verify debounce - staying in BORDER B produces 0 new events
    det_b3 = [{"bbox": [600, 160, 680, 200], "category": "person", "confidence": 0.95, "track_id": 70, "label": "person"}]
    events5 = tracker.process_detections(det_b3, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    print(f"Step 5 (Border B loitering/steady): {len(events5)} crossing events (Expected: 0)")
    assert len(events5) == 0, "Remaining in Border B should not re-trigger crossing"
    
    # Wait past cooldown to test reverse crossing B -> A
    tracker._id_cooldowns[70] = time.monotonic() - 10.0
    tracker._last_global_event_time = time.monotonic() - 5.0
    
    # Step 6: Object 70 moves back into BORDER A (y = 450, > 360) - Frame 1
    det_a3 = [{"bbox": [600, 440, 680, 480], "category": "person", "confidence": 0.93, "track_id": 70, "label": "person"}]
    events6 = tracker.process_detections(det_a3, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    
    # Frame 2 confirmation
    det_a4 = [{"bbox": [600, 450, 680, 490], "category": "person", "confidence": 0.93, "track_id": 70, "label": "person"}]
    events7 = tracker.process_detections(det_a4, frame_h, frame_w, "CAM-001", "Sector 1", "Demarcation Line", blank_frame)
    
    rev_events = events6 + events7
    print(f"Step 6 (Border B -> A reverse crossing): {len(rev_events)} events (Expected: 1)")
    assert len(rev_events) == 1, f"Expected 1 reverse crossing event, got {len(rev_events)}"
    
    evt_b_to_a = rev_events[0]
    print(f"  [B->A] Event ID: {evt_b_to_a['id']}")
    print(f"  [B->A] Direction: {evt_b_to_a['direction']}")
    print(f"  [B->A] Severity: {evt_b_to_a['severity']}")
    print(f"  [B->A] Snapshot: {evt_b_to_a['snapshot_path']}")
    assert evt_b_to_a['direction'] == 'BORDER B → BORDER A'
    assert evt_b_to_a['severity'] == 'HIGH'
    
    await persist_threat_event(evt_b_to_a)
    print("\nALL BORDER CROSSING LOGIC TESTS PASSED SUCCESSFULLY!")

asyncio.run(run_test())
