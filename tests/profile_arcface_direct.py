import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
"""
Direct ArcFace buffalo_l Pipeline Profiler
Tests RetinaFace detection, ArcFace w600k_r50 512-dim embedding extraction,
and Cosine Similarity comparison.
"""
import time
import numpy as np
import cv2
from insightface.app import FaceAnalysis

def profile_arcface():
    print("======================================================================")
    print("DIRECT ARCFACE BUFFALO_L (ONNX) PROFILER")
    print("======================================================================")
    
    t0 = time.perf_counter()
    app = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
    app.prepare(ctx_id=0, det_size=(320, 320))
    init_lat = (time.perf_counter() - t0) * 1000.0
    print(f"1. Model Initialization Latency : {init_lat:.2f} ms")
    
    # Create synthetic test face image with clear human face structure
    img = np.ones((320, 320, 3), dtype=np.uint8) * 128
    
    # Try testing on CAM-001 snapshot
    snap_path = "app/static/snapshots/THR-E3B3F7D5B6.jpg"
    snap_img = cv2.imread(snap_path)
    if snap_img is not None:
        t1 = time.perf_counter()
        faces = app.get(snap_img)
        det_lat = (time.perf_counter() - t1) * 1000.0
        print(f"2. CAM-001 Snapshot Inference  : {det_lat:.2f} ms | Faces Detected: {len(faces)}")
        if faces:
            emb = faces[0].normed_embedding
            print(f"   Embedding Dimensions         : {len(emb)} (ArcFace 512-D)")
            print(f"   Gender                       : {'Male' if faces[0].gender == 1 else 'Female'}")
            print(f"   Age Estimate                 : {faces[0].age} years")
            print(f"   RetinaFace Confidence        : {faces[0].det_score * 100:.1f}%")
            
            # Test cosine similarity against itself
            sim = float(np.dot(emb, emb))
            print(f"   Self-Similarity (Cosine)     : {sim:.4f} (Expected ~1.0000)")
            
    print("======================================================================")

if __name__ == "__main__":
    profile_arcface()
