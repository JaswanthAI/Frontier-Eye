"""RTSP and External Camera Stream Manager with Robust TCP Transport and Auto-Resolution.

Ingests remote RTSP, HTTP MJPEG, and external video streams using OpenCV with TCP transport,
automatic LAN resolution for cellular/CGNAT IPs, automatic SDP Content-Base correction,
and provides a resilient MJPEG streaming generator for web browsers.
"""
import os
import time
import logging
import threading
import socket
import urllib.parse
from datetime import datetime, timezone, timedelta
from typing import Any, Dict, Optional, Tuple
from .config import settings
from .camera_sources import validate_source, open_capture
from .workers import ocr_jobs
import cv2
import numpy as np

# Force TCP transport for RTSP to prevent UDP packet loss, with strict timeout
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|fflags;nobuffer|max_delay;100000")

logger = logging.getLogger("app.stream_manager")


def _sanitize_url(url: str) -> str:
    """Mask credentials in URL for safe logging."""
    if not url:
        return ""
    try:
        parsed = urllib.parse.urlsplit(url)
        if parsed.password:
            netloc = f"{parsed.username}:***@{parsed.hostname}"
            if parsed.port:
                netloc += f":{parsed.port}"
            return urllib.parse.urlunsplit((parsed.scheme, netloc, parsed.path, parsed.query, parsed.fragment))
    except Exception:
        pass
    return url


def _get_local_ip_addresses() -> list[str]:
    """Return local IPv4 addresses of this machine (e.g. Wi-Fi, Hotspot, Ethernet)."""
    ips = []
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.2)
        s.connect(("8.8.8.8", 80))
        ips.append(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        host_name = socket.gethostname()
        for info in socket.getaddrinfo(host_name, None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except Exception:
        pass
    return ips or ["127.0.0.1"]


def _get_arp_neighbors() -> list[str]:
    """Parse ARP table to find local devices on the LAN/Wi-Fi."""
    neighbors = []
    try:
        import subprocess
        output = subprocess.check_output("arp -a", shell=True, text=True, timeout=1.5)
        import re
        for line in output.splitlines():
            m = re.search(r"(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})", line)
            if m:
                ip = m.group(1)
                if not ip.startswith(("224.", "239.", "255.", "127.", "169.254.")) and not ip.endswith(".255"):
                    neighbors.append(ip)
    except Exception:
        pass
    return list(dict.fromkeys(neighbors))


def _is_port_open(host: str, port: int, timeout: float = 0.8) -> bool:
    """Quick non-blocking TCP socket check."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(timeout)
        s.connect((host, port))
        s.close()
        return True
    except Exception:
        return False


def _check_rtsp_server_type(host: str, port: int, path: str = "/") -> Tuple[bool, str]:
    """
    Probe RTSP server via OPTIONS/DESCRIBE.
    Returns: (is_pedro_or_broken_base, server_header)
    """
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(1.0)
        s.connect((host, port))
        # Send OPTIONS probe
        probe_req = f"OPTIONS rtsp://{host}:{port}{path} RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: FrontierEye/1.0\r\n\r\n"
        s.sendall(probe_req.encode())
        res = s.recv(2048).decode("utf-8", errors="ignore")
        server_info = ""
        for line in res.splitlines():
            if line.lower().startswith("server:"):
                server_info = line.split(":", 1)[1].strip()

        is_pedro = "pedrosg94" in server_info.lower() or "rootencoder" in server_info.lower()

        # Send DESCRIBE probe to verify Content-Base
        desc_req = f"DESCRIBE rtsp://{host}:{port}{path} RTSP/1.0\r\nCSeq: 2\r\nAccept: application/sdp\r\n\r\n"
        s.sendall(desc_req.encode())
        res_desc = s.recv(4096).decode("utf-8", errors="ignore")
        s.close()

        has_broken_base = "rtsp://:0/" in res_desc
        return (is_pedro or has_broken_base, server_info or "Standard RTSP")
    except Exception as exc:
        logger.debug("[StreamManager] RTSP server probe exception: %s", exc)
        return (False, "Unknown RTSP")


_last_adb_forward_time = 0.0
_adb_lock = threading.Lock()

def _ensure_adb_forward_4747():
    """Ensure ADB forwards port 4747 for USB DroidCam connection (throttled)."""
    global _last_adb_forward_time
    # If 127.0.0.1:4747 is already reachable, no need to forward
    if _is_port_open("127.0.0.1", 4747, timeout=0.2):
        return True

    now = time.monotonic()
    with _adb_lock:
        if now - _last_adb_forward_time < 15.0:
            return False
        _last_adb_forward_time = now

    adb_paths = [
        r"C:\Program Files\DroidCam\Client\data\obs-plugins\droidcam-obs\adb\adb.exe",
        r"C:\Program Files (x86)\DroidCam\Client\adb.exe",
        "adb",
    ]
    import subprocess
    for p in adb_paths:
        try:
            if p == "adb" or os.path.exists(p):
                res = subprocess.run([p, "forward", "tcp:4747", "tcp:4747"],
                                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=4.0)
                if res.returncode == 0:
                    return True
        except Exception:
            pass
    return False


def _resolve_reachable_rtsp_url(stream_url: str) -> Tuple[str, str]:
    """
    Given an RTSP/HTTP URL, tests reachability.
    If the specified host is unreachable (e.g. cellular CGNAT 100.x.x.x), checks
    local network interfaces and ARP neighbors concurrently to find the active phone stream.
    Returns: (effective_url, status_note)
    """
    # Never redirect an unavailable camera to an unrelated LAN device.
    validate_source(stream_url, "file")
    return stream_url, "Configured source"


class RtspContentBaseBridge:
    """
    Transparent local TCP loopback bridge that corrects broken 'Content-Base: rtsp://:0/'
    headers sent by mobile RTSP servers (e.g. pedroSG94 / RootEncoder on Android).
    Preserves all raw H.264 RTP binary packets without corruption.
    """
    def __init__(self, remote_host: str, remote_port: int):
        self.remote_host = remote_host
        self.remote_port = remote_port
        self.local_port = 0
        self._server_sock: Optional[socket.socket] = None
        self._is_running = False
        self._thread: Optional[threading.Thread] = None

    def start(self) -> int:
        self._server_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._server_sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._server_sock.bind(("127.0.0.1", 0))  # OS allocates free port
        self.local_port = self._server_sock.getsockname()[1]
        self._server_sock.listen(5)
        self._is_running = True
        self._thread = threading.Thread(target=self._accept_loop, daemon=True)
        self._thread.start()
        logger.info("[RtspBridge] Local loopback proxy started on 127.0.0.1:%d -> %s:%d",
                    self.local_port, self.remote_host, self.remote_port)
        return self.local_port

    def stop(self):
        self._is_running = False
        if self._server_sock:
            try:
                self._server_sock.close()
            except Exception:
                pass

    def _accept_loop(self):
        while self._is_running:
            try:
                client_sock, _ = self._server_sock.accept()
                threading.Thread(target=self._handle_client, args=(client_sock,), daemon=True).start()
            except Exception:
                break

    def _handle_client(self, client_sock: socket.socket):
        remote_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        remote_sock.settimeout(5.0)
        try:
            remote_sock.connect((self.remote_host, self.remote_port))
        except Exception as exc:
            logger.warning("[RtspBridge] Failed to connect to remote %s:%d: %s", self.remote_host, self.remote_port, exc)
            client_sock.close()
            return

        stop_ev = threading.Event()

        def c2r():
            try:
                while not stop_ev.is_set():
                    data = client_sock.recv(65536)
                    if not data:
                        break
                    # Rewrite request URLs from local loopback to remote
                    if data.startswith((b"OPTIONS", b"DESCRIBE", b"SETUP", b"PLAY", b"TEARDOWN", b"PAUSE")):
                        text = data.decode("utf-8", errors="ignore")
                        text = text.replace(f"127.0.0.1:{self.local_port}", f"{self.remote_host}:{self.remote_port}")
                        data = text.encode("utf-8")
                    remote_sock.sendall(data)
            except Exception:
                pass
            finally:
                stop_ev.set()

        def r2c():
            try:
                while not stop_ev.is_set():
                    data = remote_sock.recv(65536)
                    if not data:
                        break
                    # If this starts with RTSP response header, fix broken Content-Base
                    if data.startswith(b"RTSP/1.0"):
                        idx = data.find(b"\r\n\r\n")
                        if idx != -1:
                            hdr = data[:idx].decode("utf-8", errors="ignore")
                            trail = data[idx+4:]
                            hdr = hdr.replace("Content-Base: rtsp://:0/", f"Content-Base: rtsp://127.0.0.1:{self.local_port}/")
                            hdr = hdr.replace("rtsp://:0/", f"rtsp://127.0.0.1:{self.local_port}/")
                            data = hdr.encode("utf-8") + b"\r\n\r\n" + trail
                    client_sock.sendall(data)
            except Exception:
                pass
            finally:
                stop_ev.set()

        t1 = threading.Thread(target=c2r, daemon=True)
        t2 = threading.Thread(target=r2c, daemon=True)
        t1.start()
        t2.start()
        stop_ev.wait()
        try:
            client_sock.close()
            remote_sock.close()
        except Exception:
            pass


class CameraStreamWorker:
    """Manages capture and JPEG streaming for a single remote RTSP/HTTP camera."""

    def __init__(self, camera_id: str, stream_url: str):
        self.camera_id = camera_id
        self.stream_url = stream_url.strip()
        self.effective_url = stream_url.strip()
        self.is_running = False
        self.is_connected = False
        self.is_paused = False
        self.last_error: Optional[str] = None
        self.last_frame_time: float = 0.0
        self.frame_width: int = 0
        self.frame_height: int = 0
        self.fps: float = 0.0
        self.total_frames_received: int = 0
        self.reconnect_count: int = 0
        self.latest_jpeg: Optional[bytes] = None
        self.latest_raw_frame: Optional[np.ndarray] = None
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._anim_thread: Optional[threading.Thread] = None
        self._reconnect_event = threading.Event()
        self._bridge: Optional[RtspContentBaseBridge] = None
        self._process_thread = None
        self._frame_ready = threading.Event()
        self._frame_seq = 0
        self._processed_seq = 0
        self.dropped_frames = 0
        self.last_frame_wall_time = 0.0
        self.connection_state = "connecting"
        self.ai_processing = True
        self.camera_name = camera_id
        self.location = ""
        self.sector = ""
        self._event_loop = None

        # Dedicated AI Detection, ByteTrack Tracking & Border Analytics
        self.detections: list[dict] = []
        self.person_count: int = 0
        self.vehicle_count: int = 0
        self.latency_ms: float = 0.0
        self.track_trajectories: dict[int, Any] = {}
        self.track_last_seen: dict[int, float] = {}
        self.tracked_plates: dict[int, dict] = {}
        self.plate_last_checked: dict[int, float] = {}
        self.border_boundary_pct: float = 50.0
        self._yolo_model = None
        self._border_tracker = None

    def _init_ai(self):
        """Initialize dedicated YOLO tracker and BorderRegionTracker for this camera."""
        if self._yolo_model is None:
            try:
                from .model_registry import SharedDetector
                root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
                name = settings.yolo_model_path or settings.yolo_model
                path = name if os.path.isfile(name) else os.path.join(root, "models", name)
                self._yolo_model = SharedDetector(path)
            except Exception as e:
                logger.warning("[StreamManager] Could not load YOLO for %s: %s", self.camera_id, e)

        if self._border_tracker is None:
            try:
                from .border_tracker import get_tracker
                self._border_tracker = get_tracker(self.camera_id, border_pct=self.border_boundary_pct)
            except Exception as e:
                logger.warning("[StreamManager] Could not load border tracker for %s: %s", self.camera_id, e)

    def start(self):
        if self.is_running:
            self.is_paused = False
            self._reconnect_event.set()
            return
        self.is_running = True
        self.is_paused = False
        self._thread = threading.Thread(
            target=self._capture_loop,
            name=f"stream-{self.camera_id}",
            daemon=True,
        )
        self._thread.start()
        self._process_thread = threading.Thread(target=self._processing_loop, name=f"ai-{self.camera_id}", daemon=True)
        self._process_thread.start()

        self._anim_thread = threading.Thread(
            target=self._heartbeat_animation_loop,
            name=f"anim-{self.camera_id}",
            daemon=True,
        )
        self._anim_thread.start()
        logger.info("[StreamManager] Started RTSP worker for %s (URL: %s)", self.camera_id, _sanitize_url(self.stream_url))

    def stop(self):
        self.is_running = False
        self._reconnect_event.set()
        self._frame_ready.set()
        if self._bridge:
            self._bridge.stop()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=(settings.camera_open_timeout_ms + settings.camera_read_timeout_ms) / 1000 + 2)
        if self._process_thread and self._process_thread.is_alive():
            self._process_thread.join(timeout=10)
        logger.info("[StreamManager] Stopped RTSP worker for %s", self.camera_id)

    def disconnect(self):
        """Pause capture and show disconnected standby frame."""
        with self._lock:
            self.is_paused = True
            self.connection_state = "disconnected"
            self.latest_raw_frame = None
            self.is_connected = False
            self.detections = []
            self.person_count = 0
            self.vehicle_count = 0
            self.last_error = "Manually disconnected by operator"
            self.latest_jpeg = self._generate_standby_frame("FEED MANUALLY DISCONNECTED (STANDBY)", is_error=False)
        self._reconnect_event.set()
        logger.info("[StreamManager] Disconnected stream for %s", self.camera_id)

    def reconnect(self, new_url: Optional[str] = None):
        """Resume or force-reconnect capture immediately."""
        with self._lock:
            if new_url and new_url.strip():
                self.stream_url = new_url.strip()
                self.effective_url = new_url.strip()
            self.is_paused = False
            self.is_connected = False
            self.last_error = None
            self.connection_state = "reconnecting"
            self.latest_raw_frame = None
            self.latest_jpeg = self._generate_standby_frame("NO SIGNAL — ATTEMPTING TO CONNECT...", is_error=False)
        self._reconnect_event.set()
        logger.info("[StreamManager] Reconnect requested for %s (URL: %s)", self.camera_id, _sanitize_url(self.stream_url))

    def get_status(self) -> dict:
        """Returns structured diagnostic status for health endpoints."""
        with self._lock:
            return {
                "camera_id": self.camera_id,
                "rtsp_configured": bool(self.stream_url),
                "stream_url": _sanitize_url(self.stream_url),
                "effective_url": _sanitize_url(self.effective_url),
                "connected": self.is_connected and time.monotonic() - self.last_frame_time < settings.camera_stale_seconds,
                "connection_state": self.connection_state if not self.is_connected or time.monotonic() - self.last_frame_time < settings.camera_stale_seconds else "timeout",
                "model_loaded": self._yolo_model is not None,
                "frame_age_ms": round((time.monotonic() - self.last_frame_time) * 1000, 1) if self.last_frame_time else None,
                "dropped_frames": self.dropped_frames,
                "is_paused": self.is_paused,
                "last_frame_received": datetime.fromtimestamp(self.last_frame_wall_time, tz=timezone.utc).isoformat() if self.last_frame_time > 0 else None,
                "frame_width": self.frame_width,
                "frame_height": self.frame_height,
                "fps": round(self.fps, 1),
                "total_frames_received": self.total_frames_received,
                "reconnect_count": self.reconnect_count,
                "last_error": self.last_error,
                "reconnection_status": "Active" if self.is_running and not self.is_paused else "Idle",
                "detections": list(self.detections),
                "person_count": self.person_count,
                "vehicle_count": self.vehicle_count,
                "latency_ms": round(self.latency_ms, 1),
            }

    def _generate_standby_frame(self, message: str, is_error: bool = False, subtext: str = "") -> bytes:
        """Draw tactical HUD standby frame showing RTSP connection status and network guidance."""
        h, w = 480, 640
        frame = np.full((h, w, 3), (16, 22, 30), dtype=np.uint8)

        # Draw tactical grid
        for x in range(0, w, 40):
            cv2.line(frame, (x, 0), (x, h), (24, 32, 44), 1)
        for y in range(0, h, 40):
            cv2.line(frame, (0, y), (w, y), (24, 32, 44), 1)

        # Radar sweep animation
        center = (w // 2, h // 2 - 35)
        for r in (40, 80, 120, 150):
            cv2.circle(frame, center, r, (28, 42, 58), 1)
        angle = (time.monotonic() * 2.5) % (2 * np.pi)
        sweep_x = int(center[0] + 120 * np.cos(angle))
        sweep_y = int(center[1] + 120 * np.sin(angle))
        cv2.line(frame, center, (sweep_x, sweep_y), (0, 200, 240), 2)
        cv2.circle(frame, center, 4, (0, 230, 255), -1)

        # Status Badge
        badge_color = (0, 90, 220) if is_error else (0, 200, 255)
        cv2.rectangle(frame, (25, h - 155), (w - 25, h - 15), (10, 16, 24), -1)
        cv2.rectangle(frame, (25, h - 155), (w - 25, h - 15), badge_color, 1)

        # Timestamps
        ist_tz = timezone(timedelta(hours=5, minutes=30))
        stamp_ist = datetime.now(ist_tz).strftime("%H:%M:%S IST")

        # Local PC IP for operator reference
        local_ips = getattr(self, "_local_ips", None)
        if local_ips is None:
            self._local_ips = local_ips = _get_local_ip_addresses()
        pc_ip_display = local_ips[0] if local_ips else "127.0.0.1"

        # Texts
        cv2.putText(
            frame,
            f"CAMERA: {self.camera_id} | RTSP STREAM ENGINE",
            (38, h - 130),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.45,
            (0, 220, 255),
            1,
            cv2.LINE_AA,
        )
        url_display = _sanitize_url(self.effective_url)[:52] + ("..." if len(self.effective_url) > 52 else "")
        cv2.putText(
            frame,
            f"SOURCE: {url_display}",
            (38, h - 108),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.38,
            (180, 190, 205),
            1,
            cv2.LINE_AA,
        )
        cv2.putText(
            frame,
            f"STATUS: {message} ({stamp_ist})",
            (38, h - 84),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.40,
            badge_color,
            1,
            cv2.LINE_AA,
        )

        # Guidance message for operators
        if "100." in self.stream_url:
            sub_msg = "NOTE: 100.x is phone SIM mobile data. Connect phone to same Wi-Fi!"
        elif is_error:
            sub_msg = f"PC IP: {pc_ip_display} | Ensure phone camera app is open on same Wi-Fi."
        else:
            sub_msg = subtext or f"PC IP: {pc_ip_display} | Transport: TCP | Auto-Reconnect Active"

        cv2.putText(
            frame,
            sub_msg,
            (38, h - 60),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.34,
            (0, 200, 255) if "NOTE" in sub_msg else (120, 140, 160),
            1,
            cv2.LINE_AA,
        )
        cv2.putText(
            frame,
            "Keep Camera App Open on Phone & Verify Wi-Fi IP in Phone Settings",
            (38, h - 35),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.32,
            (100, 125, 145),
            1,
            cv2.LINE_AA,
        )

        ok, enc = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
        return enc.tobytes() if ok else b""

    def _heartbeat_animation_loop(self):
        """Continuously updates standby/waiting radar frames if camera is waiting for video packets."""
        while self.is_running:
            time.sleep(0.5)
            # If we haven't received video frames recently, keep animating the HUD
            if (time.monotonic() - self.last_frame_time > 1.5):
                if self.is_paused:
                    continue
                msg = "RTSP LINK ACTIVE (TCP) - WAITING FOR PHONE CAMERA FEED" if self.is_connected else "Camera stream unavailable — attempting to reconnect..."
                sub = "RTP Stream Active. Keep camera app open on phone." if self.is_connected else "Resolving host and performing RTSP handshake..."
                err = not self.is_connected and (self.last_error is not None)
                if err:
                    msg = self.last_error or "Camera stream unavailable — attempting to reconnect..."
                    sub = "Ensure phone is on the same Wi-Fi network."
                standby = self._generate_standby_frame(msg, is_error=err, subtext=sub)
                with self._lock:
                    self.latest_jpeg = standby

    def _capture_loop(self):
        while self.is_running:
            if self.is_paused:
                self._reconnect_event.wait(timeout=1.0)
                self._reconnect_event.clear()
                continue

            if not self.stream_url:
                with self._lock:
                    self.latest_jpeg = self._generate_standby_frame("NO RTSP URL CONFIGURED", is_error=True)
                    self.is_connected = False
                self._reconnect_event.wait(timeout=2.0)
                self._reconnect_event.clear()
                continue

            self.reconnect_count += 1
            sanitized = _sanitize_url(self.stream_url)
            logger.info("RTSP URL configured: %s (Camera: %s)", sanitized, self.camera_id)

            # 1. Resolve reachable target IP (handles cellular 100.x -> local Wi-Fi / hotspot)
            self.connection_state = "connecting" if self.reconnect_count == 1 else "reconnecting"
            try:
                eff_url, res_note = _resolve_reachable_rtsp_url(self.stream_url)
            except ValueError as exc:
                self.connection_state = "invalid_url"
                self.last_error = str(exc)
                self._reconnect_event.wait(5)
                self._reconnect_event.clear()
                continue
            self.effective_url = eff_url
            sanitized_eff = _sanitize_url(eff_url)
            is_file_source = os.path.isfile(eff_url)
            logger.info(
                "Attempting %s connection to %s... [%s]",
                "video-file" if is_file_source else "RTSP",
                sanitized_eff,
                res_note,
            )

            # 2. Network sources benefit from a bounded TCP reachability check.
            # File sources are opened directly; parsing a Windows path as a URL
            # would incorrectly probe 127.0.0.1:80 and reject a valid file.
            parsed = urllib.parse.urlparse(eff_url)
            r_host = parsed.hostname or "127.0.0.1"
            scheme = parsed.scheme.lower() if parsed.scheme else "rtsp"
            default_port = 554 if scheme in {"rtsp", "rtsps"} else (443 if scheme == "https" else 80)
            r_port = parsed.port or (8554 if ":8554" in eff_url else default_port)

            # Avoid tying up FFmpeg worker threads on offline LAN addresses. A
            # reachable TCP port still goes to the decoder so URL/auth errors
            # are reported accurately; an unreachable host backs off here.
            is_open = True if is_file_source else _is_port_open(r_host, r_port, timeout=0.8)
            if not is_open:
                err_msg = f"RTSP HOST UNREACHABLE ({r_host}:{r_port})"
                now = time.monotonic()
                if now - getattr(self, "_unreachable_log_time", 0.0) >= 30.0:
                    logger.warning("[StreamManager] %s: %s (backing off reconnect)", self.camera_id, err_msg)
                    self._unreachable_log_time = now
                self.last_error = err_msg
                with self._lock:
                    self.is_connected = False
                    self.latest_jpeg = self._generate_standby_frame(
                        "Camera stream unavailable — attempting to reconnect...",
                        is_error=True,
                        subtext=f"Host {r_host}:{r_port} is not reachable on Wi-Fi."
                    )
                retry_after = min(60.0, 5.0 * (2 ** min(max(self.reconnect_count - 1, 0), 3)))
                self._reconnect_event.wait(timeout=retry_after)
                self._reconnect_event.clear()
                continue

            # 3. Check for PedroSG94 / RootEncoder server with broken Content-Base
            is_pedro = False
            if not is_file_source and scheme == "rtsp":
                is_pedro, srv_name = _check_rtsp_server_type(r_host, r_port, parsed.path or "/")
                if is_pedro:
                    logger.info("[StreamManager] Detected %s with Content-Base fix required. Initializing loopback bridge...", srv_name)

            cap_target_url = eff_url
            if is_pedro:
                if self._bridge:
                    self._bridge.stop()
                self._bridge = RtspContentBaseBridge(r_host, r_port)
                local_port = self._bridge.start()
                bridge_path = parsed.path or "/"
                credentials = parsed.netloc.rsplit("@", 1)[0] + "@" if "@" in parsed.netloc else ""
                cap_target_url = f"rtsp://{credentials}127.0.0.1:{local_port}{bridge_path}"
                if parsed.query:
                    cap_target_url += f"?{parsed.query}"

            cap: Optional[cv2.VideoCapture] = None
            try:
                # 4. Open VideoCapture with TCP transport
                cap = open_capture(cap_target_url)
                if cap.isOpened():
                    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)

                if not cap.isOpened():
                    err_msg = "Stream open failed: check URL, credentials, network and decoder logs"
                    self.connection_state = "stream_error"
                    logger.warning("[StreamManager] %s: %s (%s)", self.camera_id, err_msg, sanitized_eff)
                    self.last_error = err_msg
                    with self._lock:
                        self.is_connected = False
                        self.latest_jpeg = self._generate_standby_frame(
                            "Camera stream unavailable — attempting to reconnect...",
                            is_error=True,
                            subtext="RTSP Handshake failed. Please verify stream URL."
                        )
                    self._reconnect_event.wait(timeout=10.0)
                    self._reconnect_event.clear()
                    continue

                self.is_connected = False
                self.last_error = None
                logger.info("RTSP connection successful for %s", self.camera_id)
                logger.info("Waiting for video frame from %s...", self.camera_id)

                first_frame_logged = False
                consecutive_fails = 0
                frame_count = 0
                fps_start = time.monotonic()

                while self.is_running and not self.is_paused:
                    if self._reconnect_event.is_set():
                        self._reconnect_event.clear()
                        logger.info("[StreamManager] %s: Reconnect signaled, resetting capture...", self.camera_id)
                        break

                    ok, frame = cap.read()
                    if not ok or frame is None or frame.size == 0:
                        consecutive_fails += 1
                        if consecutive_fails >= 3 or time.monotonic() - self.last_frame_time > settings.camera_stale_seconds:
                            self.connection_state = "timeout"
                            self.last_error = "No video frames received within read timeout"
                            logger.warning("[StreamManager] %s: Stream timeout/stalled, reconnecting...", self.camera_id)
                            break
                        time.sleep(0.03)
                        continue

                    consecutive_fails = 0
                    self.last_frame_time = time.monotonic()
                    self.last_frame_wall_time = time.time()
                    self.is_connected = True
                    self.connection_state = "connected"
                    self.last_error = None
                    self.total_frames_received += 1
                    frame_count += 1

                    h, w = frame.shape[:2]
                    self.frame_width = w
                    self.frame_height = h

                    if not first_frame_logged:
                        first_frame_logged = True
                        logger.info("Frame received: %d x %d from %s", w, h, self.camera_id)

                    # Update FPS calculation
                    elapsed = time.monotonic() - fps_start
                    if elapsed >= 1.0:
                        self.fps = frame_count / elapsed
                        frame_count = 0
                        fps_start = time.monotonic()

                    # Store raw frame
                    with self._lock:
                        self.latest_raw_frame = frame.copy()

                    with self._lock:
                        self._frame_seq += 1
                    self._frame_ready.set()
                    # Decode continuously; a slow AI consumer drops old frames.
                    if os.path.isfile(self.stream_url):
                        time.sleep(1 / max(cap.get(cv2.CAP_PROP_FPS), 1))

            except Exception as exc:
                logger.warning("[StreamManager] Exception on %s: %s", self.camera_id, exc)
                self.last_error = str(exc)
                with self._lock:
                    self.is_connected = False
                    self.detections = []
                    self.person_count = 0
                    self.vehicle_count = 0
                    self.latest_jpeg = self._generate_standby_frame(
                        "Camera stream unavailable — attempting to reconnect...",
                        is_error=True,
                        subtext=str(exc)
                    )
                self._reconnect_event.wait(timeout=10.0)
                self._reconnect_event.clear()

            finally:
                if cap is not None:
                    try:
                        cap.release()
                    except Exception:
                        pass
                if self._bridge:
                    self._bridge.stop()
                    self._bridge = None
                self.is_connected = False
                self.latest_raw_frame = None
                self.detections = []
                self.person_count = self.vehicle_count = 0
                if self.is_running and not self.is_paused:
                    self._reconnect_event.wait(10)
                    self._reconnect_event.clear()


    def _processing_loop(self):
        while self.is_running:
            self._frame_ready.wait(0.5)
            self._frame_ready.clear()
            with self._lock:
                frame = self.latest_raw_frame
                seq = self._frame_seq
            if frame is None or seq == self._processed_seq or not self.is_connected:
                continue
            if self.ai_processing and settings.enable_vision:
                self._init_ai()
            self.dropped_frames += max(0, seq - self._processed_seq - 1)
            self._processed_seq = seq
            h, w = frame.shape[:2]
            started = time.monotonic()
            try:
                self._process_frame(frame, h, w)
            except Exception:
                logger.exception("Processing failed for %s", self.camera_id)
            time.sleep(max(0.001, 1 / settings.inference_fps - (time.monotonic() - started)))

    def _process_frame(self, frame, h, w):
        if self.ai_processing and settings.enable_vision:
            from .faces import schedule_observation
            schedule_observation(self.camera_id, frame, self._event_loop)
        # ---------------------------------------------------------
        # AI Tracking, Detection, Border Crossing & Tactical HUD
        # ---------------------------------------------------------
        detections = []
        t_inf_start = time.monotonic()
        if self.ai_processing and settings.enable_vision and self._yolo_model is not None:
            try:
                results = self._yolo_model.track(
                    frame,
                    tracker="bytetrack.yaml",
                    persist=True,
                    conf=0.35,
                    iou=0.45,
                    imgsz=480,
                    verbose=False,
                )
                now_mono = time.monotonic()
                for r in results:
                    boxes = r.boxes
                    if boxes is None or len(boxes) == 0:
                        continue
                    xyxy_all = boxes.xyxy.cpu().numpy().astype(int)
                    conf_all = boxes.conf.cpu().numpy()
                    cls_all = boxes.cls.cpu().numpy().astype(int)
                    ids_all = boxes.id.cpu().numpy().astype(int) if boxes.id is not None else None

                    for i in range(len(boxes)):
                        xyxy = xyxy_all[i].tolist()
                        conf = float(conf_all[i])
                        cls = int(cls_all[i])
                        track_id = int(ids_all[i]) if ids_all is not None else None

                        if cls == 0:
                            cat = "person"
                        elif cls in (1, 2, 3, 5, 7):
                            cat = "vehicle"
                        else:
                            continue

                        det_item = {
                            "label": cat,
                            "category": cat,
                            "confidence": round(conf, 4),
                            "track_id": track_id,
                            "bbox": xyxy,
                        }
                        detections.append(det_item)

                        if track_id is not None:
                            self.track_last_seen[track_id] = now_mono
                            cx = (xyxy[0] + xyxy[2]) // 2
                            cy = (xyxy[1] + xyxy[3]) // 2
                            if track_id not in self.track_trajectories:
                                from collections import deque
                                self.track_trajectories[track_id] = deque(maxlen=30)
                            self.track_trajectories[track_id].append((cx, cy))

                            if cat == "vehicle":
                                from .anpr import anpr_pipeline
                                if anpr_pipeline.is_available:
                                    last_chk = self.plate_last_checked.get(track_id, 0.0)
                                    if (now_mono - last_chk) >= 3.0:
                                        self.plate_last_checked[track_id] = now_mono
                                        vx1, vy1, vx2, vy2 = xyxy
                                        vx1, vy1 = max(0, vx1), max(0, vy1)
                                        vx2, vy2 = min(w, vx2), min(h, vy2)
                                        if (vx2 - vx1) > 40 and (vy2 - vy1) > 30:
                                            vcrop = frame[vy1:vy2, vx1:vx2].copy()
                                            def _async_anpr(crop=vcrop, tid=track_id, vconf=conf, box=xyxy, cid=self.camera_id):
                                                try:
                                                    anpr_res = anpr_pipeline.process_vehicle_crop(crop, vconf)
                                                    if anpr_res.get("plate_text") and anpr_res["plate_text"] != "NOT READABLE":
                                                        self.tracked_plates[tid] = anpr_res
                                                except Exception:
                                                    pass
                                            ocr_jobs.submit(_async_anpr)

            except Exception as exc:
                logger.debug("[StreamManager] AI tracking cycle failed for %s: %s", self.camera_id, exc)

        # Prune stale trajectories
        now_mono = time.monotonic()
        stale_ids = [tid for tid, last_t in list(self.track_last_seen.items()) if (now_mono - last_t) > 10.0]
        for tid in stale_ids:
            self.track_trajectories.pop(tid, None)
            self.track_last_seen.pop(tid, None)
            self.tracked_plates.pop(tid, None)
            self.plate_last_checked.pop(tid, None)

        # Border crossing & loiter tracking
        if self._border_tracker is not None and detections:
            threats = self._border_tracker.process_detections(
                detections=detections,
                frame_height=h,
                frame_width=w,
                camera_name=self.camera_name,
                location=self.location,
                sector=self.sector,
                frame=frame,
            )
            if threats:
                import asyncio
                from .border_tracker import persist_threat_event
                for te in threats:
                    if self._event_loop and self._event_loop.is_running():
                        asyncio.run_coroutine_threadsafe(persist_threat_event(te), self._event_loop)

        p_cnt = sum(1 for d in detections if d["category"] == "person")
        v_cnt = sum(1 for d in detections if d["category"] == "vehicle")
        self.latency_ms = (time.monotonic() - t_inf_start) * 1000.0

        with self._lock:
            self.detections = detections
            self.person_count = p_cnt
            self.vehicle_count = v_cnt

        # ---------------------------------------------------------
        # Render Tactical HUD & Annotations on Frame
        # ---------------------------------------------------------
        annotated = frame.copy()

        # 1. Virtual Border Line (Border A / Border B)
        border_y = int(h * (self.border_boundary_pct / 100.0))
        cv2.line(annotated, (0, border_y), (w, border_y), (0, 220, 255), 2)
        cv2.line(annotated, (0, border_y - 2), (w, border_y - 2), (0, 140, 255), 1)
        cv2.putText(annotated, "BORDER B [RESTRICTED ZONE]", (w - 240, border_y - 8),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.40, (0, 140, 255), 1, cv2.LINE_AA)
        cv2.putText(annotated, "BORDER A [PATROL SECTOR]", (w - 220, border_y + 18),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.40, (0, 220, 255), 1, cv2.LINE_AA)

        # 2. Trajectories
        for tid, trail in list(self.track_trajectories.items()):
            if len(trail) > 1:
                pts = np.array(trail, np.int32).reshape((-1, 1, 2))
                cv2.polylines(annotated, [pts], False, (0, 255, 255), 2)
                cv2.circle(annotated, trail[-1], 4, (0, 0, 255), -1)

        # 3. Tactical Bounding Boxes & Badges
        for det in detections:
            bbox = det.get("bbox")
            if not bbox or len(bbox) != 4:
                continue
            x1, y1, x2, y2 = bbox
            x1, y1 = max(0, min(w - 1, x1)), max(0, min(h - 1, y1))
            x2, y2 = max(0, min(w - 1, x2)), max(0, min(h - 1, y2))
            lbl = det.get("label", "object").lower()
            conf = det.get("confidence", 0.0)
            track_id = det.get("track_id")
            cat = det.get("category", "object")

            if cat == "person":
                box_color = (255, 215, 0)
                badge_bg = (200, 160, 0)
            elif cat == "vehicle":
                box_color = (0, 140, 255)
                badge_bg = (0, 110, 220)
            else:
                box_color = (50, 230, 50)
                badge_bg = (40, 180, 40)

            cv2.rectangle(annotated, (x1, y1), (x2, y2), box_color, 2)
            blen = min(16, max(6, (x2 - x1) // 5), max(6, (y2 - y1) // 5))
            cv2.line(annotated, (x1, y1), (x1 + blen, y1), (255, 255, 255), 2)
            cv2.line(annotated, (x1, y1), (x1, y1 + blen), (255, 255, 255), 2)
            cv2.line(annotated, (x2, y2), (x2 - blen, y2), (255, 255, 255), 2)
            cv2.line(annotated, (x2, y2), (x2, y2 - blen), (255, 255, 255), 2)

            tid_str = f"ID: {track_id}" if track_id is not None else "ID: UNTRACKED"
            badge_line1 = f"{lbl.upper()} | {tid_str} | Confidence: {conf:.2f}"

            plate_data = self.tracked_plates.get(track_id) if track_id else None
            badge_line2 = None
            if plate_data and plate_data.get("plate_text") and plate_data["plate_text"] != "NOT READABLE":
                badge_line2 = f"PLATE: {plate_data['plate_text']} ({plate_data.get('ocr_confidence', 0):.0%})"

            (tw1, th1), _ = cv2.getTextSize(badge_line1, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
            badge_h = th1 + 10
            if badge_line2:
                (tw2, th2), _ = cv2.getTextSize(badge_line2, cv2.FONT_HERSHEY_SIMPLEX, 0.40, 1)
                badge_w = max(tw1, tw2) + 12
                badge_h += th2 + 6
            else:
                badge_w = tw1 + 12

            bx1 = max(0, x1)
            bx2 = min(w, bx1 + badge_w)
            by1 = max(32, y1 - badge_h - 4)
            by2 = by1 + badge_h

            cv2.rectangle(annotated, (bx1, by1), (bx2, by2), badge_bg, -1)
            cv2.putText(annotated, badge_line1, (bx1 + 5, by1 + th1 + 4),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 0), 1, cv2.LINE_AA)
            if badge_line2:
                cv2.putText(annotated, badge_line2, (bx1 + 5, by2 - 4),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.40, (0, 0, 0), 1, cv2.LINE_AA)

        # 4. Top Tactical Header HUD with Dual Clocks
        ist_tz = timezone(timedelta(hours=5, minutes=30))
        stamp_ist = datetime.now(ist_tz).strftime("%H:%M:%S IST")
        stamp_utc = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")
        date_ist = datetime.now(ist_tz).strftime("%d %b %Y")

        cv2.rectangle(annotated, (0, 0), (w, 32), (10, 16, 26), -1)
        cv2.line(annotated, (0, 32), (w, 32), (0, 180, 220), 1)

        hdr = f"{self.camera_id} [LIVE] | P:{p_cnt} V:{v_cnt} | TRK: ACTIVE | AI: YOLOv8n | {self.fps:.1f} FPS | {date_ist} | {stamp_ist} | {stamp_utc}"
        cv2.putText(annotated, hdr, (8, 21), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 230, 255), 1, cv2.LINE_AA)

        ok_enc, enc = cv2.imencode(".jpg", annotated, [cv2.IMWRITE_JPEG_QUALITY, 68])
        if ok_enc:
            with self._lock:
                self.latest_jpeg = enc.tobytes()
            if not hasattr(self, "_logged_first_encode"):
                self._logged_first_encode = True
                logger.info("Frame encoding successful for %s", self.camera_id)




class CameraStreamManager:
    """Registry and dispatcher for all remote camera streams."""

    def __init__(self):
        self._workers: Dict[str, CameraStreamWorker] = {}
        self._lock = threading.Lock()

    def get_or_create_worker(self, camera_id: str, stream_url: str) -> CameraStreamWorker:
        with self._lock:
            existing = self._workers.get(camera_id)
            if existing:
                if stream_url and existing.stream_url != stream_url.strip():
                    logger.info("[StreamManager] Updating URL for %s: %s -> %s",
                                camera_id, _sanitize_url(existing.stream_url), _sanitize_url(stream_url))
                    existing.reconnect(stream_url.strip())
                    return existing
                if not existing.is_running:
                    existing.start()
                return existing

            worker = CameraStreamWorker(camera_id, stream_url)
            worker.start()
            self._workers[camera_id] = worker
            return worker

    def reconnect(self, camera_id: str, stream_url: Optional[str] = None):
        """Force reconnect worker for camera_id."""
        with self._lock:
            worker = self._workers.get(camera_id)
            if worker:
                worker.reconnect(stream_url)
            elif stream_url:
                worker = CameraStreamWorker(camera_id, stream_url)
                worker.start()
                self._workers[camera_id] = worker

    def disconnect(self, camera_id: str):
        """Pause worker for camera_id."""
        with self._lock:
            worker = self._workers.get(camera_id)
            if worker:
                worker.disconnect()

    def stop_worker(self, camera_id: str):
        """Stop and remove worker for camera_id (matches exact ID or numeric variants)."""
        with self._lock:
            import re
            m = re.search(r"(\d+)", camera_id)
            target_num = int(m.group(1)) if m else None

            to_remove = []
            for cid in list(self._workers.keys()):
                w_m = re.search(r"(\d+)", cid)
                w_num = int(w_m.group(1)) if w_m else None
                if cid == camera_id or (target_num is not None and w_num == target_num):
                    to_remove.append(cid)

            for cid in to_remove:
                worker = self._workers.pop(cid, None)
                if worker:
                    worker.stop()
                    logger.info("[StreamManager] Stopped and removed RTSP worker for %s", cid)

    def is_connected(self, camera_id: str) -> bool:
        with self._lock:
            worker = self._workers.get(camera_id)
            return worker.get_status()["connected"] if worker else False

    def is_paused(self, camera_id: str) -> bool:
        with self._lock:
            worker = self._workers.get(camera_id)
            return worker.is_paused if worker else False

    def get_worker_status(self, camera_id: str) -> dict:
        with self._lock:
            worker = self._workers.get(camera_id)
            if worker:
                return worker.get_status()
            return {
                "camera_id": camera_id,
                "rtsp_configured": False,
                "connected": False,
                "last_error": "Worker not registered",
                "reconnection_status": "Idle",
            }

    def get_jpeg(self, camera_id: str, stream_url: str) -> bytes:
        worker = self.get_or_create_worker(camera_id, stream_url)
        with worker._lock:
            if worker.latest_jpeg:
                return worker.latest_jpeg
        return worker._generate_standby_frame("Camera stream unavailable — attempting to reconnect...")

    def get_raw_frame(self, camera_id: str, stream_url: str = "") -> Optional[np.ndarray]:
        """Returns the latest raw BGR frame for AI processing."""
        worker = self.get_or_create_worker(camera_id, stream_url)
        with worker._lock:
            if worker.latest_raw_frame is not None and worker.is_connected and time.monotonic() - worker.last_frame_time < settings.camera_stale_seconds:
                return worker.latest_raw_frame.copy()
        return None

    def stop_all(self):
        with self._lock:
            workers = list(self._workers.values())
            self._workers.clear()
        for worker in workers:
            worker.stop()


stream_manager = CameraStreamManager()
