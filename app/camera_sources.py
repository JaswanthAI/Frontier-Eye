"""Validate configured sources without guessing a different camera's address."""
import os
from urllib.parse import urlsplit


def validate_source(value: str, stream_type: str = "rtsp") -> str:
    value = (value or "").strip()
    if not value:
        return value  # Saved offline configuration is supported.
    if value.isdecimal() or value.startswith("webcam://device:"):
        index = value.split(":")[-1]
        if not index.isdecimal():
            raise ValueError("Local camera index must be a non-negative integer")
        return value
    if stream_type == "file" and os.path.isfile(value):
        return value
    try:
        parsed = urlsplit(value)
        if parsed.scheme.lower() not in {"rtsp", "rtsps", "http", "https"} or not parsed.hostname:
            raise ValueError("Use an RTSP/HTTP stream URL, local camera index, or existing video file")
        if parsed.port is not None and not 1 <= parsed.port <= 65535:
            raise ValueError("Invalid stream port")
    except ValueError as exc:
        raise ValueError(f"Invalid camera URL: {exc}") from exc
    return value


def capture_source(value):
    return int(value.split(":")[-1]) if value.isdecimal() or value.startswith("webcam://device:") else value


def open_capture(value):
    import cv2
    from .config import settings
    source = capture_source(value)
    if isinstance(source, int):
        # Windows camera drivers differ: prefer DirectShow, then Media Foundation,
        # then OpenCV's automatic backend. Always release failed handles so a retry
        # cannot leave the device locked.
        backends = [cv2.CAP_DSHOW, cv2.CAP_MSMF, cv2.CAP_ANY] if os.name == "nt" else [cv2.CAP_ANY]
        cap = None
        for backend in backends:
            candidate = cv2.VideoCapture(source, backend)
            if candidate.isOpened():
                cap = candidate
                break
            candidate.release()
        if cap is None:
            cap = cv2.VideoCapture()
    else:
        cap = cv2.VideoCapture(source, cv2.CAP_FFMPEG, [
            cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, settings.camera_open_timeout_ms,
            cv2.CAP_PROP_READ_TIMEOUT_MSEC, settings.camera_read_timeout_ms,
        ])
    if cap.isOpened():
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
    return cap
