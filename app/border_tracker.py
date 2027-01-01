"""Border A/B region tracker for cross-region movement, loitering, crowd, and virtual depth zones.

Tracks the center-Y position, trajectories, dwell times, and behavioral dynamics of detected objects.
BORDER_B = upper region (y < boundary) -> Restricted Zone / Demarcation
BORDER_A = lower region (y >= boundary) -> Patrol Sector / Foreground

Supports:
- Virtual Line Crossing (BORDER_A <-> BORDER_B)
- Restricted Zone Loitering (dwell >= 10s with low displacement)
- Crowd Detection (person count >= 4 sustained >= 3s)
- Virtual 50m Depth Zones (Zones 1-10: 0-500m) with PLAIN / ELEVATED terrain modes
- Real Scikit-Learn IsolationForest Anomaly Scorer
- Real-time JPEG Snapshot generation to app/static/snapshots/
- Dual persistence to both threat_events and alerts database tables
"""
import asyncio
import logging
import math
import os
import time
from datetime import datetime, timezone
from typing import Any
import uuid
import cv2
import numpy as np

logger = logging.getLogger(__name__)

# Minimum frames an object must stay in a region before its region is confirmed
_REGION_CONFIRM_FRAMES = 2
# Cooldown seconds per tracking_id - prevents event storm
_COOLDOWN_PER_ID: float = 6.0
# Global event cooldown (seconds) - limits total alarm rate
_GLOBAL_COOLDOWN: float = 1.5
# Snapshot storage directory
_SNAPSHOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "static", "snapshots"))
os.makedirs(_SNAPSHOT_DIR, exist_ok=True)


class BorderRegionTracker:
    """
    Per-camera border A/B region tracker and perimeter defense analytics engine.
    """

    def __init__(self, camera_id: str, border_pct: float = 50.0, terrain_mode: str = "PLAIN"):
        self.camera_id = camera_id
        self.border_pct = border_pct  # 0-100; percentage from top = BORDER_B / BORDER_A boundary
        self.terrain_mode = terrain_mode.upper()  # 'PLAIN' or 'ELEVATED'

        # {track_id: dict}
        self._track_regions: dict[int, dict] = {}
        self._track_last_seen: dict[int, float] = {}
        # {track_id: last_event_time}
        self._id_cooldowns: dict[int, float] = {}
        self._last_global_event_time: float = 0.0

        # Loitering tracking: {track_id: {'entered_at': float, 'init_pos': (cx, cy), 'last_alert': float}}
        self._loiter_track: dict[int, dict] = {}
        self.loiter_threshold_sec: float = 10.0

        # Crowd tracking
        self.crowd_threshold: int = 4
        self.crowd_persistence_sec: float = 3.0
        self._crowd_start_time: float | None = None
        self._last_crowd_alert_time: float = 0.0

        # Initialize Scikit-Learn IsolationForest baseline
        self._init_anomaly_model()

    def _init_anomaly_model(self) -> None:
        try:
            from sklearn.ensemble import IsolationForest
            np.random.seed(42)
            n_samples = 150
            speeds = np.random.uniform(10.0, 70.0, (n_samples, 1))
            dwells = np.random.uniform(1.0, 10.0, (n_samples, 1))
            zones = np.random.uniform(1.0, 8.0, (n_samples, 1))
            vars_ = np.random.uniform(5.0, 30.0, (n_samples, 1))
            X = np.hstack([speeds, dwells, zones, vars_])
            self._iso_forest = IsolationForest(n_estimators=30, contamination=0.08, random_state=42)
            self._iso_forest.fit(X)
        except Exception as e:
            logger.warning("[BorderTracker] Failed to init IsolationForest: %s", e)
            self._iso_forest = None

    def reset(self) -> None:
        """Clear all active tracking state on model switch or camera reset."""
        self._track_regions.clear()
        self._track_last_seen.clear()
        self._id_cooldowns.clear()
        self._loiter_track.clear()
        self._crowd_start_time = None
        self._last_global_event_time = 0.0

    def update_boundary(self, border_pct: float) -> None:
        self.border_pct = max(0.0, min(100.0, border_pct))

    def set_terrain(self, terrain_mode: str) -> None:
        self.terrain_mode = terrain_mode.upper() if terrain_mode.upper() in ("PLAIN", "ELEVATED") else "PLAIN"

    def _get_region(self, y_pct: float) -> str:
        """
        y_pct = center-Y as percentage of frame height (0=top, 100=bottom).
        BORDER B = above the boundary line (y_pct < border_pct)  -> Upper / Restricted Zone
        BORDER A = below the boundary line (y_pct >= border_pct) -> Lower / Patrol Sector
        """
        return "BORDER B" if y_pct < self.border_pct else "BORDER A"

    def get_depth_zone(self, y2_pct: float) -> dict[str, Any]:
        """
        Map normalized bottom Y-coordinate (0-100%) to 10 virtual 50m surveillance depth zones.
        Zone 1: 0-50m (bottom of frame, closest to camera)
        ...
        Zone 10: 450-500m (top horizon, farthest from camera)
        """
        clamped_y = max(0.0, min(100.0, y2_pct))
        raw_pct = (100.0 - clamped_y) / 100.0  # 0.0 at bottom, 1.0 at top

        if self.terrain_mode == "ELEVATED":
            depth_factor = math.pow(raw_pct, 1.25)
        else:
            depth_factor = raw_pct

        est_meters = round(depth_factor * 500.0, 1)
        z_id = min(10, max(1, int(est_meters // 50) + 1))
        start_m = (z_id - 1) * 50
        end_m = z_id * 50

        return {
            "zone_id": z_id,
            "zone_name": f"Zone {z_id} ({start_m}-{end_m}m)",
            "range_meters": f"{start_m}-{end_m}m",
            "estimated_distance_m": est_meters,
            "terrain": self.terrain_mode,
            "is_virtual": True,
        }

    def _score_anomaly(self, speed: float, dwell: float, zone_id: int, disp_var: float) -> float:
        if self._iso_forest is None:
            return 0.05
        try:
            feats = np.array([[float(speed), float(dwell), float(zone_id), float(disp_var)]])
            score = float(self._iso_forest.decision_function(feats)[0])
            return score
        except Exception:
            return 0.05

    def _save_snapshot(self, frame: np.ndarray | None, event_id: str, label: str) -> str:
        """Save a live JPEG snapshot for the event."""
        if frame is None or not isinstance(frame, np.ndarray) or frame.size == 0:
            return ""
        try:
            filename = f"{event_id}.jpg"
            filepath = os.path.join(_SNAPSHOT_DIR, filename)
            snap = frame.copy()
            h, w = snap.shape[:2]
            cv2.rectangle(snap, (0, 0), (w, 36), (15, 23, 42), -1)
            cv2.putText(
                snap,
                f"FRONTIER EYE ALERT | {label} | {datetime.now(timezone.utc).strftime('%H:%M:%S UTC')}",
                (12, 24),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (0, 220, 255),
                2,
            )
            cv2.imwrite(filepath, snap, [cv2.IMWRITE_JPEG_QUALITY, 85])
            return f"/static/snapshots/{filename}"
        except Exception as exc:
            logger.warning("[BorderTracker] Failed to save snapshot: %s", exc)
            return ""

    def process_detections(
        self,
        detections: list[dict],
        frame_height: int,
        frame_width: int,
        camera_name: str = "",
        location: str = "",
        sector: str = "",
        frame: np.ndarray | None = None,
    ) -> list[dict]:
        now = time.monotonic()
        events = []
        seen_ids: set[int] = set()

        person_detections = [d for d in detections if d.get("category") == "person"]

        # 1. Per-Track Region Crossing, Loitering, and Depth Zones
        for det in detections:
            track_id = det.get("track_id")
            if track_id is None:
                continue
            seen_ids.add(track_id)
            self._track_last_seen[track_id] = now

            bbox = det.get("bbox", [0, 0, 0, 0])
            if len(bbox) < 4:
                continue

            x1, y1, x2, y2 = bbox[:4]
            center_x = (x1 + x2) / 2.0
            center_y = (y1 + y2) / 2.0
            y_pct = (center_y / max(frame_height, 1)) * 100.0
            y2_pct = (y2 / max(frame_height, 1)) * 100.0

            depth_info = self.get_depth_zone(y2_pct)
            det["depth_zone"] = depth_info

            new_region = self._get_region(y_pct)

            if track_id not in self._track_regions:
                self._track_regions[track_id] = {
                    "region": new_region,
                    "region_count": 1,
                    "last_y_pct": y_pct,
                    "candidate_region": new_region,
                    "candidate_count": 1,
                    "first_seen": now,
                    "positions": [(center_x, center_y, now)],
                }
                if new_region == "BORDER B":
                    self._loiter_track[track_id] = {
                        "entered_at": now,
                        "init_pos": (center_x, center_y),
                        "last_alert": 0.0,
                    }
                continue

            state = self._track_regions[track_id]
            old_region = state["region"]
            state["positions"].append((center_x, center_y, now))
            if len(state["positions"]) > 40:
                state["positions"].pop(0)

            if new_region == state.get("candidate_region"):
                state["candidate_count"] = state.get("candidate_count", 0) + 1
            else:
                state["candidate_region"] = new_region
                state["candidate_count"] = 1

            state["last_y_pct"] = y_pct

            dwell_sec = max(0.1, now - state["first_seen"])
            if len(state["positions"]) >= 2:
                p_old = state["positions"][0]
                p_cur = state["positions"][-1]
                dt = max(0.1, p_cur[2] - p_old[2])
                dist_px = math.hypot(p_cur[0] - p_old[0], p_cur[1] - p_old[1])
                speed_px_sec = dist_px / dt
                disp_var = float(np.var([p[0] for p in state["positions"]])) if len(state["positions"]) > 3 else 10.0
            else:
                speed_px_sec = 25.0
                disp_var = 10.0

            anom_score = self._score_anomaly(speed_px_sec, dwell_sec, depth_info["zone_id"], disp_var)
            det["anomaly_score"] = round(anom_score, 3)
            det["is_anomaly"] = bool(anom_score < -0.22)

            # A. Virtual Line Crossing Detection
            if (
                new_region != old_region
                and state.get("candidate_count", 0) >= _REGION_CONFIRM_FRAMES
            ):
                state["region"] = new_region
                state["candidate_count"] = 0

                id_last = self._id_cooldowns.get(track_id, 0.0)
                global_last = self._last_global_event_time
                if (now - id_last) >= _COOLDOWN_PER_ID and (now - global_last) >= _GLOBAL_COOLDOWN:
                    self._id_cooldowns[track_id] = now
                    self._last_global_event_time = now

                    direction = f"{old_region} → {new_region}"
                    cat = det.get("category", "person")
                    conf = det.get("confidence", 0.90)
                    sev = "HIGH"
                    event_type = "Border Crossing"

                    evt_id = f"THR-{uuid.uuid4().hex[:10].upper()}"
                    snap_url = self._save_snapshot(frame, evt_id, f"BORDER CROSSING ({direction})")

                    event = {
                        "id": evt_id,
                        "camera_id": self.camera_id,
                        "camera_name": camera_name or "CAM-001",
                        "event_type": event_type,
                        "severity": sev,
                        "object_type": cat,
                        "tracking_id": track_id,
                        "previous_region": old_region,
                        "current_region": new_region,
                        "direction": direction,
                        "confidence": round(conf, 4),
                        "snapshot_path": snap_url,
                        "location": location or "Perimeter Sector 1",
                        "sector": sector or "Demarcation Line",
                        "status": "NEW",
                        "timestamp": datetime.now(timezone.utc),
                        "zone": depth_info["zone_name"],
                        "anomaly_score": round(anom_score, 3),
                    }
                    events.append(event)
                    logger.info("[BorderTracker] BORDER CROSSING DETECTED: Track %s %s (Severity: %s, Zone: %s)", track_id, direction, sev, depth_info["zone_name"])

                if new_region == "BORDER B" and track_id not in self._loiter_track:
                    self._loiter_track[track_id] = {
                        "entered_at": now,
                        "init_pos": (center_x, center_y),
                        "last_alert": 0.0,
                    }
                elif new_region == "BORDER A":
                    self._loiter_track.pop(track_id, None)

            # B. Restricted Zone Loitering Detection
            if new_region == "BORDER B":
                if track_id not in self._loiter_track:
                    self._loiter_track[track_id] = {
                        "entered_at": now,
                        "init_pos": (center_x, center_y),
                        "last_alert": 0.0,
                    }
                loiter_info = self._loiter_track[track_id]
                dwell_time = now - loiter_info["entered_at"]
                init_x, init_y = loiter_info["init_pos"]
                disp = math.hypot(center_x - init_x, center_y - init_y)

                if dwell_time >= self.loiter_threshold_sec and disp < 90.0:
                    if (now - loiter_info["last_alert"]) >= 30.0 and (now - self._last_global_event_time) >= 3.0:
                        loiter_info["last_alert"] = now
                        self._last_global_event_time = now

                        evt_id = f"THR-{uuid.uuid4().hex[:10].upper()}"
                        snap_url = self._save_snapshot(frame, evt_id, f"Loitering Detected ({dwell_time:.0f}s)")

                        event = {
                            "id": evt_id,
                            "camera_id": self.camera_id,
                            "camera_name": camera_name or "Local Laptop Camera",
                            "event_type": "Loitering in Restricted Zone",
                            "severity": "HIGH",
                            "object_type": det.get("category", "person"),
                            "tracking_id": track_id,
                            "previous_region": "BORDER B",
                            "current_region": "BORDER B",
                            "direction": f"STATIONARY ({dwell_time:.0f}s dwell)",
                            "confidence": round(det.get("confidence", 0.90), 4),
                            "snapshot_path": snap_url,
                            "location": location or "Perimeter Sector 1",
                            "sector": sector or "Restricted Sector B",
                            "status": "NEW",
                            "timestamp": datetime.now(timezone.utc),
                            "zone": depth_info["zone_name"],
                            "anomaly_score": round(anom_score, 3),
                        }
                        events.append(event)
                        logger.info("[BorderTracker] LOITERING ALERT: Track %d dwelt %0.1fs in Restricted Zone", track_id, dwell_time)

        # 2. Crowd Detection (Person Count >= 4 sustained >= 3s)
        p_count = len(person_detections)
        if p_count >= self.crowd_threshold:
            if self._crowd_start_time is None:
                self._crowd_start_time = now
            elif (now - self._crowd_start_time) >= self.crowd_persistence_sec:
                if (now - self._last_crowd_alert_time) >= 30.0 and (now - self._last_global_event_time) >= 3.0:
                    self._last_crowd_alert_time = now
                    self._last_global_event_time = now

                    evt_id = f"THR-{uuid.uuid4().hex[:10].upper()}"
                    snap_url = self._save_snapshot(frame, evt_id, f"Crowd Gathering ({p_count} Persons)")

                    event = {
                        "id": evt_id,
                        "camera_id": self.camera_id,
                        "camera_name": camera_name or "Local Laptop Camera",
                        "event_type": "Crowd Gathering Detected",
                        "severity": "HIGH",
                        "object_type": f"crowd ({p_count} persons)",
                        "tracking_id": None,
                        "previous_region": "PERIMETER",
                        "current_region": "PERIMETER",
                        "direction": f"{p_count} Persons Concentrated",
                        "confidence": 0.95,
                        "snapshot_path": snap_url,
                        "location": location or "Perimeter Sector 1",
                        "sector": sector or "Observation Zone",
                        "status": "NEW",
                        "timestamp": datetime.now(timezone.utc),
                        "zone": "Multi-Zone Assembly",
                        "anomaly_score": -0.28,
                    }
                    events.append(event)
                    logger.info("[BorderTracker] CROWD ALERT: %d persons detected sustained for >= 3s", p_count)
        else:
            self._crowd_start_time = None

        # 3. Occlusion-Resistant Pruning (Keep tracks for 10s of grace)
        stale_ids = [tid for tid, last_t in self._track_last_seen.items() if (now - last_t) > 10.0]
        for tid in stale_ids:
            self._track_regions.pop(tid, None)
            self._track_last_seen.pop(tid, None)
            self._loiter_track.pop(tid, None)
            self._id_cooldowns.pop(tid, None)

        return events


# Global tracker registry per camera
_camera_trackers: dict[str, BorderRegionTracker] = {}


def get_tracker(camera_id: str = "CAM-001", border_pct: float = 50.0) -> BorderRegionTracker:
    cid = camera_id.strip()
    if cid not in _camera_trackers:
        _camera_trackers[cid] = BorderRegionTracker(cid, border_pct=border_pct, terrain_mode="PLAIN")
    return _camera_trackers[cid]


async def persist_threat_event(event: dict) -> None:
    """
    Persist threat event to both threat_events table AND alerts table
    so the live dashboard, notifications, and incident log update in real-time.
    """
    try:
        from .database import AsyncSessionLocal
        from .models import ThreatEvent, Alert

        async with AsyncSessionLocal() as session:
            te = ThreatEvent(
                id=event["id"],
                camera_id=event["camera_id"],
                camera_name=event.get("camera_name", "Local Laptop Camera"),
                event_type=event["event_type"],
                severity=event["severity"],
                object_type=event["object_type"],
                tracking_id=event.get("tracking_id"),
                previous_region=event["previous_region"],
                current_region=event["current_region"],
                direction=event["direction"],
                confidence=event["confidence"],
                snapshot_path=event.get("snapshot_path", ""),
                location=event.get("location", "Perimeter Sector 1"),
                sector=event.get("sector", "Demarcation Line"),
                status="NEW",
                timestamp=event["timestamp"],
            )
            session.add(te)

            alt_id = f"ALT-{event['id'].replace('THR-', '')}"
            alt = Alert(
                id=alt_id,
                alert_type="Unauthorized Border Crossing",
                severity=event["severity"],
                camera=event["camera_id"],
                camera_id=event["camera_id"],
                location=event.get("location", "Perimeter Sector 1"),
                sector=event.get("sector", "Demarcation Line"),
                timestamp=event["timestamp"].isoformat(),
                tracking_id=str(event.get("tracking_id", "")),
                confidence=event["confidence"],
                status="ACTIVE",
                description=f"BORDER CROSSING: Track #{event.get('tracking_id', 'N/A')} ({event.get('direction', 'N/A')}) at {event.get('zone', 'Sector 1')}",
                snapshot_url=event.get("snapshot_path", ""),
                assigned_to="Border Patrol Quick Response Team",
            )
            session.add(alt)

            await session.commit()
            logger.info("[BorderTracker] Persisted ThreatEvent %s & Alert %s to database", event["id"], alt_id)
    except Exception as exc:
        logger.error("[BorderTracker] Failed to persist threat event & alert: %s", exc)
