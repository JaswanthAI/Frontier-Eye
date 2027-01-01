# Frontier Eye V3 — Run Guide

## Requirements
- Windows 10/11, Python 3.12+, Node.js 18+
- NVIDIA driver/CUDA-capable PyTorch for GPU inference (CPU fallback is supported)
- A browser camera permission for CAM-001 when using the browser-camera bridge

## First-time setup
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Set-Location frontend
npm install
Set-Location ..
```

## Start
Use `start.ps1` from PowerShell or `start.bat` from Command Prompt. The frontend is served on http://127.0.0.1:5173 and the FastAPI backend on http://127.0.0.1:8000.

For CAM-001, allow camera access when the browser asks. The browser bridge owns one MediaStream and uploads fresh, session-sequenced frames to the backend. Camera status is ONLINE only while fresh valid frames advance.

## Verification
- Health: http://127.0.0.1:8000/health
- API documentation: http://127.0.0.1:8000/docs
- Frontend: http://127.0.0.1:5173

The supplied models and SQLite database are included. Network cameras remain honestly offline until their configured RTSP/MJPEG endpoint is reachable from the target machine.
