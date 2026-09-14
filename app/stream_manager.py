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
from typing import Dict, Optional, Tuple
import cv2
import numpy as np

# Force TCP transport for RTSP to prevent UDP packet loss, and set strict 4s timeout (delimited by |)
os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp|stimeout;4000000|fflags;nobuffer|max_delay;500000"

logger = logging.getLogger("app.stream_manager")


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


def _resolve_reachable_rtsp_url(stream_url: str) -> Tuple[str, str]:
    """
    Given an RTSP URL (such as rtsp://100.77.252.59:8554/), tests reachability.
    If the specified host is unreachable (e.g. cellular CGNAT 100.x.x.x), checks
    known local network interfaces (like Wi-Fi 10.192.65.230:8554) to find the active phone stream.
    Returns: (effective_url, status_note)
    """
    try:
        parsed = urllib.parse.urlparse(stream_url)
        host = parsed.hostname
        port = parsed.port or 8554
    except Exception:
        return stream_url, "Invalid URL"

    if not host:
        return stream_url, "No host in URL"

    # 1. Direct test of user-specified host:port
    if _is_port_open(host, port, timeout=0.8):
        return stream_url, f"Direct ({host}:{port})"

    # 2. Check known LAN fallback candidates
    candidate_ips = ["10.192.65.230", "192.168.137.2", "192.168.137.1"]
    for cand_ip in candidate_ips:
        if cand_ip != host and _is_port_open(cand_ip, port, timeout=0.5):
            effective = stream_url.replace(host, cand_ip)
            logger.info("[StreamManager] Host %s unreachable. Auto-resolved LAN endpoint: %s", host, effective)
            return effective, f"LAN auto-resolved ({cand_ip}:{port})"

    # 3. Fast scan of /24 subnet dynamic IPs
    try:
        for i in (230, 108, 100, 101, 102, 105, 110, 150, 200):
            cand_ip = f"10.192.65.{i}"
            if cand_ip != host and _is_port_open(cand_ip, port, timeout=0.2):
                effective = stream_url.replace(host, cand_ip)
                logger.info("[StreamManager] Discovered active RTSP device at %s", effective)
                return effective, f"Discovered on LAN ({cand_ip}:{port})"
    except Exception:
        pass

    return stream_url, f"Host unreachable ({host}:{port})"


class RtspContentBaseBridge:
    """
    Transparent local TCP loopback proxy that corrects broken 'Content-Base: rtsp://:0/'
    headers sent by certain mobile RTSP servers (e.g. pedroSG94 / RootEncoder on Android).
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
        except Exception:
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
        self.latest_jpeg: Optional[bytes] = None
        self._lock = threading.Lock()
        self._thread: Optional[threading.Thread] = None
        self._anim_thread: Optional[threading.Thread] = None
        self._reconnect_event = threading.Event()
        self._bridge: Optional[RtspContentBaseBridge] = None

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

        self._anim_thread = threading.Thread(
            target=self._heartbeat_animation_loop,
            name=f"anim-{self.camera_id}",
            daemon=True,
        )
        self._anim_thread.start()
        logger.info("[StreamManager] Started RTSP worker for %s (%s)", self.camera_id, self.stream_url)

    def stop(self):
        self.is_running = False
        self._reconnect_event.set()
        if self._bridge:
            self._bridge.stop()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        logger.info("[StreamManager] Stopped RTSP worker for %s", self.camera_id)

    def disconnect(self):
        """Pause capture and show disconnected standby frame."""
        with self._lock:
            self.is_paused = True
            self.is_connected = False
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
            self.latest_jpeg = self._generate_standby_frame("CONNECTING TO RTSP STREAM (TCP)...", is_error=False)
        self._reconnect_event.set()
        logger.info("[StreamManager] Reconnect requested for %s (%s)", self.camera_id, self.stream_url)

    def _generate_standby_frame(self, message: str, is_error: bool = False, subtext: str = "") -> bytes:
        """Draw tactical HUD standby frame showing RTSP connection status."""
        h, w = 480, 640
        frame = np.full((h, w, 3), (16, 22, 30), dtype=np.uint8)

        # Draw tactical grid
        for x in range(0, w, 40):
            cv2.line(frame, (x, 0), (x, h), (24, 32, 44), 1)
        for y in range(0, h, 40):
            cv2.line(frame, (0, y), (w, y), (24, 32, 44), 1)

        # Radar sweep animation
        center = (w // 2, h // 2 - 25)
        for r in (40, 80, 120, 160):
            cv2.circle(frame, center, r, (28, 42, 58), 1)
        angle = (time.monotonic() * 2.5) % (2 * np.pi)
        sweep_x = int(center[0] + 130 * np.cos(angle))
        sweep_y = int(center[1] + 130 * np.sin(angle))
        cv2.line(frame, center, (sweep_x, sweep_y), (0, 200, 240), 2)
        cv2.circle(frame, center, 4, (0, 230, 255), -1)

        # Status Badge
        badge_color = (0, 90, 220) if is_error else (0, 200, 255)
        cv2.rectangle(frame, (30, h - 140), (w - 30, h - 25), (10, 16, 24), -1)
        cv2.rectangle(frame, (30, h - 140), (w - 30, h - 25), badge_color, 1)

        # Timestamps
        ist_tz = timezone(timedelta(hours=5, minutes=30))
        stamp_ist = datetime.now(ist_tz).strftime("%H:%M:%S IST")
        stamp_utc = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

        # Texts
        cv2.putText(
            frame,
            f"CAMERA: {self.camera_id} | RTSP STREAM ENGINE",
            (45, h - 114),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.45,
            (0, 220, 255),
            1,
            cv2.LINE_AA,
        )
        url_display = self.effective_url[:55] + ("..." if len(self.effective_url) > 55 else "")
        cv2.putText(
            frame,
            f"SOURCE: {url_display}",
            (45, h - 92),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.40,
            (180, 190, 205),
            1,
            cv2.LINE_AA,
        )
        cv2.putText(
            frame,
            f"STATUS: {message} ({stamp_ist})",
            (45, h - 68),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.42,
            badge_color,
            1,
            cv2.LINE_AA,
        )
        sub_msg = subtext or "Transport: TCP (rtsp_transport=tcp) | Auto-Reconnect Active"
        cv2.putText(
            frame,
            sub_msg,
            (45, h - 45),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.35,
            (120, 140, 160),
            1,
            cv2.LINE_AA,
        )

        ok, enc = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
        return enc.tobytes() if ok else b""

    def _heartbeat_animation_loop(self):
        """Continuously updates standby/waiting radar frames if camera is waiting for video packets."""
        while self.is_running:
            time.sleep(0.1)
            # If we haven't received video frames recently, keep animating the HUD
            if (time.monotonic() - self.last_frame_time > 1.5):
                if self.is_paused:
                    continue
                msg = "RTSP LINK ACTIVE (TCP) - WAITING FOR PHONE CAMERA FEED" if self.is_connected else "CONNECTING TO RTSP STREAM (TCP)..."
                sub = "RTP Stream Active. Keep camera app open on phone." if self.is_connected else "Resolving host and performing RTSP handshake..."
                err = not self.is_connected and (self.last_error is not None)
                if err:
                    msg = self.last_error or "RTSP CONNECTION ERROR"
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

            # 1. Resolve reachable target IP (handles cellular 100.x -> local Wi-Fi 10.192.x)
            eff_url, res_note = _resolve_reachable_rtsp_url(self.stream_url)
            self.effective_url = eff_url
            logger.info("[StreamManager] Connecting %s: %s [%s]", self.camera_id, eff_url, res_note)

            # 2. Check if host:port is reachable before launching VideoCapture
            parsed = urllib.parse.urlparse(eff_url)
            r_host = parsed.hostname or "127.0.0.1"
            r_port = parsed.port or 8554

            if not _is_port_open(r_host, r_port, timeout=1.0):
                err_msg = f"RTSP HOST UNREACHABLE ({r_host}:{r_port})"
                logger.warning("[StreamManager] %s: %s", self.camera_id, err_msg)
                self.last_error = err_msg
                with self._lock:
                    self.is_connected = False
                self._reconnect_event.wait(timeout=3.0)
                self._reconnect_event.clear()
                continue

            # 3. Start transparent SDP Content-Base loopback bridge
            if self._bridge:
                self._bridge.stop()
            self._bridge = RtspContentBaseBridge(r_host, r_port)
            local_port = self._bridge.start()
            bridge_url = f"rtsp://127.0.0.1:{local_port}/"

            cap: Optional[cv2.VideoCapture] = None
            try:
                # Open with loopback bridge first (fixes Pedro's Content-Base bug), fallback to direct
                cap = cv2.VideoCapture(bridge_url, cv2.CAP_FFMPEG)
                if not cap.isOpened():
                    cap.release()
                    cap = cv2.VideoCapture(eff_url, cv2.CAP_FFMPEG)

                if not cap.isOpened():
                    err_msg = "RTSP HANDSHAKE FAILED - PROTOCOL ERROR"
                    logger.warning("[StreamManager] %s: %s (%s)", self.camera_id, err_msg, eff_url)
                    self.last_error = err_msg
                    with self._lock:
                        self.is_connected = False
                    self._reconnect_event.wait(timeout=3.0)
                    self._reconnect_event.clear()
                    continue

                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                self.is_connected = True
                self.last_error = None
                logger.info("[StreamManager] Connected to RTSP stream: %s (%s)", self.camera_id, eff_url)

                consecutive_fails = 0
                while self.is_running and not self.is_paused:
                    if self._reconnect_event.is_set():
                        self._reconnect_event.clear()
                        logger.info("[StreamManager] %s: Reconnect signaled, resetting capture...", self.camera_id)
                        break

                    ok, frame = cap.read()
                    if not ok or frame is None or frame.size == 0:
                        consecutive_fails += 1
                        if consecutive_fails > 80:
                            logger.warning("[StreamManager] %s: Stream timeout/stalled, resetting connection...", self.camera_id)
                            break
                        time.sleep(0.03)
                        continue

                    consecutive_fails = 0
                    self.last_frame_time = time.monotonic()

                    # Add Tactical HUD Overlay
                    h, w = frame.shape[:2]
                    ist_tz = timezone(timedelta(hours=5, minutes=30))
                    stamp_ist = datetime.now(ist_tz).strftime("%H:%M:%S IST")
                    stamp_utc = datetime.now(timezone.utc).strftime("%H:%M:%S UTC")

                    cv2.rectangle(frame, (0, 0), (w, 30), (10, 16, 26), -1)
                    cv2.line(frame, (0, 30), (w, 30), (0, 180, 220), 1)
                    hdr = f"{self.camera_id} | RTSP [LIVE] | {w}x{h} | {stamp_ist} | {stamp_utc}"
                    cv2.putText(
                        frame, hdr, (8, 20),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 230, 255), 1, cv2.LINE_AA
                    )

                    ok_enc, enc = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 68])
                    if ok_enc:
                        with self._lock:
                            self.latest_jpeg = enc.tobytes()

                    time.sleep(0.02)  # ~40-50 FPS pacing

            except Exception as exc:
                logger.warning("[StreamManager] Exception on %s: %s", self.camera_id, exc)
                self.last_error = str(exc)
                with self._lock:
                    self.is_connected = False
                self._reconnect_event.wait(timeout=3.0)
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
                    logger.info("[StreamManager] Updating URL for %s: %s -> %s", camera_id, existing.stream_url, stream_url)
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

    def is_connected(self, camera_id: str) -> bool:
        with self._lock:
            worker = self._workers.get(camera_id)
            return worker.is_connected if worker else False

    def is_paused(self, camera_id: str) -> bool:
        with self._lock:
            worker = self._workers.get(camera_id)
            return worker.is_paused if worker else False

    def get_jpeg(self, camera_id: str, stream_url: str) -> bytes:
        worker = self.get_or_create_worker(camera_id, stream_url)
        with worker._lock:
            if worker.latest_jpeg:
                return worker.latest_jpeg
        return worker._generate_standby_frame("INITIALIZING STREAM...")


stream_manager = CameraStreamManager()
