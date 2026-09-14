"""One-shot DB migration: add missing columns to surveillance.db"""
import sqlite3

conn = sqlite3.connect("surveillance.db")
c = conn.cursor()

# ---- cameras table ----
camera_migrations = [
    ("stream_type",       "ALTER TABLE cameras ADD COLUMN stream_type TEXT DEFAULT 'webcam'"),
    ("stream_url",        "ALTER TABLE cameras ADD COLUMN stream_url TEXT DEFAULT ''"),
    ("stream_username",   "ALTER TABLE cameras ADD COLUMN stream_username TEXT DEFAULT ''"),
    ("stream_password",   "ALTER TABLE cameras ADD COLUMN stream_password TEXT DEFAULT ''"),
    ("camera_type",       "ALTER TABLE cameras ADD COLUMN camera_type TEXT DEFAULT 'Fixed'"),
    ("border_boundary_pct", "ALTER TABLE cameras ADD COLUMN border_boundary_pct REAL DEFAULT 50.0"),
]

print("=== cameras table ===")
for col, sql in camera_migrations:
    try:
        c.execute(sql)
        print(f"  [ADDED] {col}")
    except sqlite3.OperationalError as e:
        if "duplicate column" in str(e).lower():
            print(f"  [SKIP]  {col} already exists")
        else:
            print(f"  [ERR]   {col}: {e}")

conn.commit()

# ---- alerts table ----
print("\n=== alerts table columns ===")
c.execute("PRAGMA table_info(alerts)")
alert_cols = {row[1] for row in c.fetchall()}
print(" ", sorted(alert_cols))

# The Alert ORM model uses 'alert_type' — seed.py uses 'alert_type' too — check DB
if "alert_type" not in alert_cols:
    try:
        c.execute("ALTER TABLE alerts ADD COLUMN alert_type TEXT DEFAULT ''")
        print("  [ADDED] alert_type")
    except Exception as e:
        print(f"  [ERR] alert_type: {e}")
else:
    print("  [OK] alert_type present")

conn.commit()

# ---- threat_events table ----
print("\n=== threat_events table ===")
c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='threat_events'")
te = c.fetchone()
print(f"  exists: {te is not None}")

if te is None:
    print("  [INFO] threat_events will be created by SQLAlchemy on next startup")

# ---- vehicle_records / suspect_vehicles ----
for tname in ("vehicle_records", "suspect_vehicles"):
    c.execute(f"SELECT name FROM sqlite_master WHERE type='table' AND name='{tname}'")
    row = c.fetchone()
    print(f"  {tname}: exists={row is not None}")

# ---- Check detection_events for anomaly_score ----
c.execute("PRAGMA table_info(detection_events)")
de_cols = {row[1] for row in c.fetchall()}
print("\n=== detection_events columns ===")
print(" ", sorted(de_cols))

conn.commit()
conn.close()
print("\nMigration complete.")
