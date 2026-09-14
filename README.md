# FRONTIER EYE V3 — AI Border Surveillance & Tactical Video Analytics Platform

A high-performance border security and intelligent tactical surveillance platform combining YOLO real-time vision, ByteTrack multi-object tracking, Border A/B intelligence, threat alerts, InsightFace / ArcFace face recognition, EasyOCR ANPR, and video enhancement.

---

## Key Features

1. **CAM-001 Live Surveillance**: High-resolution webcam / DirectShow live feed with dynamic boundary adjustment.
2. **Real-time YOLO & CUDA Inference**: Ground-level CCTV and aerial tracking using fine-tuned models:
   - `frontier_visdrone_best.pt` (VisDrone drone/aerial trained)
   - `frontier_dawn_best.pt` (DAWN adverse-weather / low-light trained)
   - `yolov8n.pt` (Standard ground surveillance)
3. **ByteTrack Object Tracking**: Persistent track IDs across temporary occlusions.
4. **Border A / B Intelligence**:
   - Real-time detection of Border A → B and Border B → A crossings.
   - 2-frame debouncing to eliminate false positive boundary flutter.
5. **Instant Threat Generation & Snapshot Capture**: High-severity threat events, automatic JPEG snapshots stored in `app/static/snapshots/`.
6. **Facility Threat Alarm**: Instant audio alarm with enable/disable toggles.
7. **InsightFace / ArcFace Face Matching**: 512-dimension face embedding extraction & similarity matching.
8. **EasyOCR License Plate Recognition (ANPR)**: CLAHE + bilateral filtering with Indian plate format validation and suspect database matching.
9. **IsolationForest Anomaly Detection**: Unsupervised spatial-temporal anomaly scoring.
10. **Tactical Command Center Frontend**: 16 dedicated responsive pages built with React 19, TypeScript, Recharts, and Tailwind CSS.

---

## Directory Structure

```
FRONTIER EYE V3/
├── app/                        # FastAPI Backend Application
│   ├── routers/                # 14 Modular REST routers
│   ├── static/                 # Static assets, alarm sound, and snapshots
│   ├── anpr.py                 # EasyOCR pipeline
│   ├── border_tracker.py       # Border tracking & IsolationForest
│   ├── config.py               # Pydantic settings
│   ├── database.py             # SQLAlchemy async engine
│   ├── main.py                 # FastAPI entrypoint
│   ├── models.py               # Database schemas
│   ├── schemas.py              # Pydantic validation schemas
│   ├── seed.py                 # Database seeder
│   ├── stream_manager.py       # MJPEG & WebSocket streamer
│   └── vision.py               # Camera & ML inference worker
│
├── frontend/                   # React 19 Frontend
│   ├── public/                 # Public assets & alarm sound
│   ├── src/                    # UI Components, pages, and API clients
│   └── package.json            # Frontend dependencies
│
├── models/                     # Production Trained Models
│   ├── frontier_visdrone_best.pt
│   ├── frontier_dawn_best.pt
│   ├── yolov8n.pt
│   └── yolo11s.pt
│
├── tests/                      # Automated Regression Test Suite
├── surveillance.db             # Pre-seeded SQLite database
├── requirements.txt            # Python dependencies
├── start.bat                   # 1-Click Windows Batch Launcher
├── start.ps1                   # 1-Click PowerShell Launcher
└── README.md
```

---

## Quick Start (Local Run)

### 1. Backend Setup
Ensure Python 3.12+ is installed:
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Frontend Setup
Ensure Node.js 18+ is installed:
```powershell
cd frontend
npm install
cd ..
```

### 3. Launch System
Run either launcher:
```bat
start.bat
```
Or via PowerShell:
```powershell
.\start.ps1
```

- **Frontend Command Center**: http://localhost:5173
- **Backend Swagger API Docs**: http://localhost:8000/docs
- **Live Stream Endpoint**: http://localhost:8000/camera/video_feed
