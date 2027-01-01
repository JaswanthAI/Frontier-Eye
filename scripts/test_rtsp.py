#!/usr/bin/env python3
"""
Frontier Eye — Independent RTSP Camera Stream Diagnostic Tool.
Tests complete pipeline from TCP socket, RTSP handshake, SDP parsing,
RTP packet streaming to OpenCV frame decoding and snapshot saving.

Usage:
    python scripts/test_rtsp.py [rtsp_url]

Example:
    python scripts/test_rtsp.py rtsp://<camera-ip>:8554/
"""
import sys
import os
import socket
import time
import urllib.parse

# Ensure project root is in sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

# Prefer TCP transport and set timeout
os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp|stimeout;3000000|fflags;nobuffer|max_delay;500000"


def print_step(step_num: int, title: str):
    print(f"\n[{step_num}] {title}")
    print("-" * 50)


def main():
    target_url = sys.argv[1].strip() if len(sys.argv) > 1 else ""
    if not target_url:
        print("=" * 60)
        print("  FRONTIER EYE - RTSP STREAM DIAGNOSTIC UTILITY")
        print("=" * 60)
        target_url = input("\nEnter RTSP stream URL (e.g. rtsp://<camera-ip>:8554/): ").strip()
        if not target_url:
            print("No URL provided. Exiting.")
            sys.exit(1)

    print(f"\nTesting RTSP Target: {target_url}")

    # Parse URL
    try:
        parsed = urllib.parse.urlparse(target_url)
        host = parsed.hostname
        port = parsed.port or 554
        path = parsed.path or "/"
    except Exception as e:
        print(f"FAILED to parse URL: {e}")
        sys.exit(1)

    if not host:
        print("ERROR: No hostname or IP in URL.")
        sys.exit(1)

    # STEP 1: Check Cellular CGNAT IP warning
    print_step(1, "IP Address & Network Validation")
    print(f"Host: {host}")
    print(f"Port: {port}")
    print(f"Path: {path}")
    if host.startswith("100."):
        print("\n[WARNING] Host starts with 100.x (Carrier-Grade NAT / Cellular Data).")
        print("Your PC CANNOT reach a phone's cellular IP directly!")
        print("FIX: Connect your phone and PC to the SAME Wi-Fi network and use the Wi-Fi IP address.")

    # STEP 2: TCP Socket Reachability
    print_step(2, "Testing TCP Port Reachability")
    t0 = time.time()
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(2.5)
    try:
        s.connect((host, port))
        latency_ms = (time.time() - t0) * 1000
        print(f"SUCCESS: Port {port} on {host} is OPEN! (Latency: {latency_ms:.1f}ms)")
    except Exception as e:
        print(f"FAILED: Could not connect to {host}:{port}")
        print(f"Reason: {e}")
        print("\nTroubleshooting Tips:")
        print("1. Ensure your camera app is currently open and broadcasting on your phone.")
        print("2. Verify your phone and computer are connected to the exact same Wi-Fi network.")
        print("3. Check Windows Firewall or router AP Isolation settings.")
        sys.exit(1)

    # STEP 3: RTSP Handshake (OPTIONS & DESCRIBE)
    print_step(3, "Testing RTSP Protocol Handshake")
    try:
        probe_req = f"OPTIONS rtsp://{host}:{port}{path} RTSP/1.0\r\nCSeq: 1\r\nUser-Agent: FrontierEye/1.0\r\n\r\n"
        s.sendall(probe_req.encode())
        res_opts = s.recv(2048).decode("utf-8", errors="ignore")
        print("OPTIONS Response received:")
        server_name = "Unknown"
        for l in res_opts.splitlines():
            if l.lower().startswith(("rtsp/", "server:", "public:")):
                print(f"   {l}")
            if l.lower().startswith("server:"):
                server_name = l.split(":", 1)[1].strip()

        desc_req = f"DESCRIBE rtsp://{host}:{port}{path} RTSP/1.0\r\nCSeq: 2\r\nAccept: application/sdp\r\n\r\n"
        s.sendall(desc_req.encode())
        res_desc = s.recv(4096).decode("utf-8", errors="ignore")
        s.close()

        has_broken_base = "rtsp://:0/" in res_desc
        print(f"\nServer Software: {server_name}")
        if has_broken_base:
            print("Detected PedroSG94 / RootEncoder bug: 'Content-Base: rtsp://:0/'.")
            print("Frontier Eye's automatic loopback bridge will seamlessly handle this stream.")
    except Exception as e:
        print(f"Handshake error: {e}")
        s.close()

    # STEP 4: OpenCV Frame Acquisition
    print_step(4, "Testing OpenCV VideoCapture & Frame Decoding")
    import cv2
    from app.stream_manager import stream_manager, RtspContentBaseBridge

    cap_url = target_url
    bridge = None
    if "8554" in target_url or "rtsp://:0/" in locals().get("res_desc", ""):
        print("Starting local RTSP loopback bridge for PedroSG94 / port 8554...")
        bridge = RtspContentBaseBridge(host, port)
        lport = bridge.start()
        cap_url = f"rtsp://127.0.0.1:{lport}{path}"
        print(f"Bridge active on 127.0.0.1:{lport}")

    print(f"Opening cv2.VideoCapture({cap_url})...")
    cap = cv2.VideoCapture(cap_url, cv2.CAP_FFMPEG)
    if cap.isOpened():
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)

    print(f"cap.isOpened(): {cap.isOpened()}")
    if not cap.isOpened():
        print("FAILED: OpenCV could not open the stream.")
        if bridge:
            bridge.stop()
        sys.exit(1)

    print("Waiting for first video frame from camera...")
    frame_captured = False
    for i in range(20):
        t_read = time.time()
        ok, frame = cap.read()
        dt = time.time() - t_read
        if ok and frame is not None and frame.size > 0:
            h, w = frame.shape[:2]
            print(f"SUCCESS: Frame {i+1} received! Dimensions: {w}x{h} ({dt*1000:.1f}ms)")
            out_file = "snapshot_test.jpg"
            cv2.imwrite(out_file, frame)
            print(f"Saved snapshot to: {os.path.abspath(out_file)}")
            frame_captured = True
            break
        time.sleep(0.05)

    cap.release()
    if bridge:
        bridge.stop()

    if frame_captured:
        print("\n" + "=" * 50)
        print("🎉 ALL TESTS PASSED! RTSP stream is 100% operational.")
        print("=" * 50)
    else:
        print("\n" + "=" * 50)
        print("[!] RTSP connection succeeded, but no video frames were decoded.")
        print("Tips: Ensure the camera app is in the FOREGROUND on the phone and the screen is ON.")
        print("=" * 50)


if __name__ == "__main__":
    main()
