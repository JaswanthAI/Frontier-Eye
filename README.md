# FRONTIER EYE

## AI-Based Intelligent Video Analytics Platform for Border Surveillance Using Existing CCTV Infrastructure

Frontier Eye is an AI-powered video analytics platform that transforms existing CCTV infrastructure into an intelligent, automated border-surveillance system.

Instead of replacing conventional CCTV cameras, Frontier Eye adds an AI intelligence layer capable of detecting, tracking, analyzing, and identifying suspicious activities in real time. The platform combines computer vision, YOLO-based object detection, ByteTrack tracking, border-zone intelligence, ANPR, face recognition, anomaly detection, CCTV health monitoring, video enhancement, and real-time alerting in a centralized surveillance dashboard.

> **We are not replacing CCTV; we are giving existing CCTV intelligence.**

---

## Key Features

- **Live CCTV Surveillance** – Real-time camera streaming, monitoring, and multi-camera architecture.
- **AI Object Detection** – YOLO11s-based person and vehicle detection with confidence scores and counting.
- **Object Tracking** – ByteTrack-based persistent tracking with Track IDs and movement analysis.
- **Border A/B Intelligence** – Virtual border line with Border A and Border B zones.
- **Bidirectional Border Crossing** – Detects both A → B and B → A movements and generates threat events.
- **Threat Detection** – Loitering, unusual movement, unauthorized movement, suspicious objects, crowd density, and unauthorized vehicles.
- **ANPR** – Automatic Number Plate Recognition using EasyOCR.
- **Face Recognition** – InsightFace / ArcFace-based person matching.
- **CCTV Health Monitoring** – Signal loss, disconnection, low-light, degradation, frame drops, and camera re-initialization.
- **Video Enhancement** – Designed for low-light, fog, rain, dust, haze, sandstorms, and snow conditions.
- **Adaptive AI Models** – Specialized DAWN and VisDrone models for different surveillance environments.
- **Evidence Generation** – Automatic snapshots, timestamps, Track IDs, CSV logs, and database persistence.
- **Real-Time Alerts** – WebSocket alerts, notifications, threat popups, and alarm sounds.
- **Surveillance Dashboard** – Live cameras, threats, alerts, ANPR, face matching, events, camera health, and system controls.
- **Dark & Light Themes** – Professional command-center interface with persistent theme selection.

---

## System Architecture

```text
Existing CCTV Infrastructure
            |
            v
       Camera Feed
            |
            v
     OpenCV Frame Capture
            |
            v
    Video Quality Analysis
            |
            v
    AI Video Enhancement
            |
            v
      YOLO11s Detection
     Person / Vehicle
            |
            v
      ByteTrack Tracking
       Persistent IDs
            |
            v
    Border A/B Intelligence
            |
            v
   Threat & Behavior Analysis
            |
       +----+----+
       |         |
       v         v
     ANPR    Face Matching
       |         |
       +----+----+
            |
            v
     Event & Evidence
   Database / CSV / Images
            |
            v
      Real-Time Alerts
            |
            v
   Frontier Eye Dashboard
```

---

## AI Pipeline

```text
CCTV Feed
   ↓
Frame Capture
   ↓
Video Quality Analysis
   ↓
AI Video Enhancement
   ↓
YOLO11s Object Detection
   ↓
ByteTrack Object Tracking
   ↓
Border A/B Analysis
   ↓
Threat & Behaviour Analysis
   ↓
ANPR / Face Matching
   ↓
Threat Classification
   ↓
Snapshot + Event Logging
   ↓
Real-Time Alert
   ↓
Surveillance Dashboard
```

---

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React + Vite |
| Backend | Python + FastAPI + Uvicorn |
| Computer Vision | OpenCV |
| Object Detection | Ultralytics YOLO11s |
| Object Tracking | ByteTrack |
| Face Recognition | InsightFace / ArcFace |
| ANPR | EasyOCR |
| Anomaly Detection | Scikit-learn / Isolation Forest |
| Database | SQLite + aiosqlite |
| Real-Time Communication | WebSocket |
| Video Streaming | MJPEG |
| Deep Learning | PyTorch |
| GPU Acceleration | CUDA |
| Programming | Python 3.12.10 |
| Datasets | DAWN + VisDrone |
| GPU | NVIDIA RTX 3050 6GB |

---

## Custom AI Models

Frontier Eye uses custom-trained YOLO11s models for specialized surveillance environments.

### DAWN Model

The DAWN model is fine-tuned for adverse-weather and difficult-visibility conditions including:

- Dust storms
- Fog
- Haze
- Mist
- Rain
- Sandstorms
- Snow

**DAWN Validation Performance**

| Metric | Result |
|---|---:|
| Precision | 84.36% |
| Recall | 76.37% |
| F1 Score | 79.84% |
| mAP@50 | 74.03% |
| mAP@50-95 | 47.96% |
| GPU FPS | 58.2 |
| GPU Latency | 17.19 ms |

### VisDrone Model

The VisDrone model is trained for aerial/drone surveillance imagery.

**VisDrone Validation Performance**

| Metric | Result |
|---|---:|
| Precision | 73.37% |
| Recall | 55.70% |
| F1 Score | 62.83% |
| mAP@50 | 52.70% |
| mAP@50-95 | 29.85% |
| GPU FPS | 61.8 |
| GPU Latency | 16.19 ms |

Both custom models use the Frontier Eye two-class mapping:

```text
0 = Person
1 = Vehicle
```

---

## Performance

Tested using an NVIDIA RTX 3050 6GB Laptop GPU.

```text
DAWN
GPU Inference Latency : 13.43 ms
Total GPU Latency     : 17.19 ms
End-to-End FPS        : 58.2

VisDrone
GPU Inference Latency : 16.19 ms
End-to-End FPS        : 61.8
```

The benchmark also covered dataset integrity, model integrity, detection accuracy, inference performance, and operational functionality.

---

## Project Structure

```text
FRONTIER EYE V3/
│
├── app/
│   ├── routers/
│   ├── services/
│   ├── static/
│   └── ...
│
├── frontend/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── ...
│
├── models/
│   ├── dawn_best.pt
│   └── visdrone_best.pt
│
├── scripts/
├── requirements.txt
├── .env.example
└── README.md
```

---

## Installation

### 1. Clone Repository

```bash
git clone https://github.com/YOUR_USERNAME/frontier-eye.git
cd frontier-eye
```

### 2. Create Python Environment

Windows:

```cmd
py -3.12 -m venv .venv
.venv\Scripts\activate
```

### 3. Install Dependencies

```cmd
pip install -r requirements.txt
```

### 4. Configure Environment

Create a `.env` file using `.env.example` and configure the required application settings.

---

## Run Backend

```cmd
.venv\Scripts\activate
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Backend:

```text
http://127.0.0.1:8000
```

API Documentation:

```text
http://127.0.0.1:8000/docs
```

---

## Run Frontend

Open another terminal:

```cmd
cd frontend
npm install
npm run dev
```

Frontend:

```text
http://localhost:5173
```

---

## Camera Support

Frontier Eye is designed to work with existing CCTV infrastructure.

Supported camera sources can include:

- Local USB/webcam cameras
- RTSP cameras
- WebRTC-compatible sources
- Network CCTV streams
- Multi-camera deployments

Example RTSP format:

```text
rtsp://<camera-ip>:<port>/<stream>
```

---

## Innovation

1. AI intelligence layer over existing CCTV infrastructure.
2. Border A/B zone intelligence.
3. Bidirectional border-crossing detection.
4. Environment-aware AI model selection.
5. Custom adverse-weather detection.
6. Aerial surveillance support.
7. Persistent object tracking.
8. Automated threat evidence generation.
9. Integrated ANPR.
10. ArcFace-based person matching.
11. CCTV infrastructure health monitoring.
12. Real-time threat alerts and alarm system.
13. Centralized surveillance dashboard.
14. Modular architecture for future sensor integration.

---

## Why Frontier Eye?

Traditional CCTV mainly provides video that must be continuously monitored by security personnel.

Frontier Eye adds an intelligent AI layer:

```text
Traditional CCTV

Camera
  ↓
Video Feed
  ↓
Human Monitoring
  ↓
Manual Detection
  ↓
Manual Response
```

```text
Frontier Eye

Existing CCTV
     ↓
AI Video Processing
     ↓
Automatic Detection
     ↓
Object Tracking
     ↓
Border Intelligence
     ↓
Threat Analysis
     ↓
ANPR / Face Matching
     ↓
Evidence Generation
     ↓
Real-Time Alert
     ↓
Human Decision
```

The platform reduces dependence on continuous manual monitoring while keeping authorized human operators in the decision-making loop.

---

## Applications

Frontier Eye can be adapted for:

- International borders
- Military installations
- Airports
- Seaports
- Railway infrastructure
- Industrial facilities
- Critical infrastructure
- Government facilities
- Large campuses
- Restricted zones
- High-security installations

---

## Future Scope

- Thermal camera integration
- Infrared/night-vision analytics
- Drone integration
- Cross-camera person re-identification
- Advanced vehicle re-identification
- Radar and sensor integration
- Edge AI deployment
- Multi-GPU processing
- Larger border-specific datasets
- Improved night-time enhancement
- Advanced behavioural analysis
- Geospatial intelligence
- Distributed multi-site surveillance

---

## Limitations

Current benchmark limitations include:

- No dedicated held-out test split for the reported datasets.
- VisDrone has an aerial-domain gap compared with fixed border CCTV.
- No MOT ground-truth dataset for quantitative tracking metrics.
- No ground-truth crossing video dataset for border-crossing accuracy.
- ANPR accuracy was not quantitatively evaluated against a labeled plate dataset.
- Face recognition accuracy was not quantitatively evaluated against a labeled benchmark.
- Additional field data is required for complete real-world validation.

---

## Benchmark

The Frontier Eye benchmark evaluates:

- Precision
- Recall
- F1 Score
- mAP@50
- mAP@50-95
- GPU inference latency
- End-to-end FPS
- P95 latency
- Dataset integrity
- Model integrity
- Runtime verification
- Operational video testing

The reported results are based on actual model and system testing rather than synthetic accuracy claims.

---

## Hardware

```text
GPU       : NVIDIA GeForce RTX 3050 Laptop GPU
VRAM      : 6 GB
CUDA      : 12.8
PyTorch   : 2.11.0+cu128
Python    : 3.12.10
```

---

## Responsible AI

Frontier Eye is designed as a surveillance-assistance and decision-support platform.

AI-generated detections, alerts, face matches, and other outputs should be reviewed by authorized human operators before critical decisions are made.

Deployment should follow applicable privacy, surveillance, data-protection, and operational-security requirements.

---

## Acknowledgements

Frontier Eye uses and builds upon open-source technologies and research including:

- Ultralytics YOLO
- ByteTrack
- OpenCV
- InsightFace / ArcFace
- EasyOCR
- PyTorch
- FastAPI
- React
- Vite
- DAWN Dataset
- VisDrone Dataset

---



### Project

**AI-Based Intelligent Video Analytics Platform for Border Surveillance Using Existing CCTV Infrastructure**

---

# FRONTIER EYE

### Turning Existing CCTV Into Intelligent Surveillance

> **We are not replacing CCTV; we are giving existing CCTV intelligence.**
