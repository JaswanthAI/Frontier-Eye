import sys, os
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
"""
Phase 1: Startup & Core Infrastructure Latency Benchmark
Measures API health response latency, DB query latency, and parses model load times.
"""
import time
import urllib.request
import json
import sqlite3
import statistics

def benchmark_health(n=20):
    url = "http://127.0.0.1:8000/health"
    latencies = []
    response_data = None
    for _ in range(n):
        t0 = time.perf_counter()
        req = urllib.request.Request(url)
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = resp.read()
            latencies.append((time.perf_counter() - t0) * 1000.0)
            if response_data is None:
                response_data = json.loads(data.decode("utf-8"))
        time.sleep(0.05)
    return latencies, response_data

def benchmark_db_direct(n=20):
    latencies = []
    for _ in range(n):
        t0 = time.perf_counter()
        conn = sqlite3.connect("surveillance.db")
        cursor = conn.cursor()
        cursor.execute("SELECT COUNT(*) FROM detection_events")
        _ = cursor.fetchone()
        conn.close()
        latencies.append((time.perf_counter() - t0) * 1000.0)
    return latencies

def benchmark_static_asset():
    url = "http://127.0.0.1:8000/static/alarm.wav"
    t0 = time.perf_counter()
    req = urllib.request.Request(url, method="HEAD")
    with urllib.request.urlopen(req, timeout=5) as resp:
        status = resp.status
        length = resp.headers.get("Content-Length")
    latency = (time.perf_counter() - t0) * 1000.0
    return status, length, latency

def main():
    print("======================================================================")
    print("PHASE 1: STARTUP & CORE INFRASTRUCTURE LATENCY BENCHMARK")
    print("======================================================================")
    
    health_lats, health_data = benchmark_health()
    db_lats = benchmark_db_direct()
    asset_status, asset_len, asset_lat = benchmark_static_asset()
    
    print(f"API Health Endpoint (/health):")
    print(f"  Response Data : {health_data}")
    print(f"  Min Latency   : {min(health_lats):.2f} ms")
    print(f"  Avg Latency   : {statistics.mean(health_lats):.2f} ms")
    print(f"  P95 Latency   : {statistics.quantiles(health_lats, n=20)[18]:.2f} ms")
    print(f"  Max Latency   : {max(health_lats):.2f} ms")
    print()
    print(f"SQLite Direct Query Latency:")
    print(f"  Min Latency   : {min(db_lats):.2f} ms")
    print(f"  Avg Latency   : {statistics.mean(db_lats):.2f} ms")
    print(f"  P95 Latency   : {statistics.quantiles(db_lats, n=20)[18]:.2f} ms")
    print(f"  Max Latency   : {max(db_lats):.2f} ms")
    print()
    print(f"Static Asset (/static/alarm.wav):")
    print(f"  HTTP Status   : {asset_status}")
    print(f"  Content-Length: {asset_len} bytes")
    print(f"  Latency       : {asset_lat:.2f} ms")
    print("======================================================================")

if __name__ == "__main__":
    main()
