from datetime import datetime, timedelta
from pathlib import Path
import sqlite3
import threading
import time

import psutil
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "ram_monitor.db"
app = FastAPI(title="RAM Usage After Startup Monitor")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    with db_connection() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS system_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recorded_at TEXT NOT NULL,
                total_mb REAL NOT NULL,
                used_mb REAL NOT NULL,
                available_mb REAL NOT NULL,
                percent REAL NOT NULL,
                cpu_percent REAL NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS process_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                recorded_at TEXT NOT NULL,
                pid INTEGER NOT NULL,
                name TEXT NOT NULL,
                memory_mb REAL NOT NULL,
                cpu_percent REAL NOT NULL
            )
        """)
        conn.commit()

init_db()

def collect_processes():
    rows = []
    for proc in psutil.process_iter(["pid", "name", "memory_info", "cpu_percent"]):
        try:
            info = proc.info
            mem = info.get("memory_info")
            rows.append({
                "pid": info.get("pid"),
                "name": info.get("name") or "Unknown",
                "memory_mb": round(mem.rss / (1024 * 1024), 2) if mem else 0,
                "cpu_percent": round(info.get("cpu_percent") or 0, 1),
            })
        except (psutil.NoSuchProcess, psutil.AccessDenied, psutil.ZombieProcess):
            continue
    rows.sort(key=lambda x: x["memory_mb"], reverse=True)
    return rows

def save_snapshot():
    try:
        vm = psutil.virtual_memory()
        stamp = datetime.now().isoformat(timespec="seconds")
        processes = collect_processes()
        with db_connection() as conn:
            conn.execute(
                """INSERT INTO system_history
                (recorded_at,total_mb,used_mb,available_mb,percent,cpu_percent)
                VALUES (?,?,?,?,?,?)""",
                (stamp, vm.total / 1048576, vm.used / 1048576,
                 vm.available / 1048576, vm.percent, psutil.cpu_percent(interval=None))
            )
            conn.executemany(
                """INSERT INTO process_history
                (recorded_at,pid,name,memory_mb,cpu_percent) VALUES (?,?,?,?,?)""",
                [(stamp, p["pid"], p["name"], p["memory_mb"], p["cpu_percent"])
                 for p in processes[:40]]
            )
            # Keep the database small: retain roughly the latest 7 days at 2-second polling.
            cutoff = (datetime.now() - timedelta(days=7)).isoformat(timespec="seconds")
            conn.execute("DELETE FROM system_history WHERE recorded_at < ?", (cutoff,))
            conn.execute("DELETE FROM process_history WHERE recorded_at < ?", (cutoff,))
            conn.commit()
    except Exception as exc:
        print("Snapshot error:", exc)

def background_collector():
    while True:
        save_snapshot()
        time.sleep(5)

threading.Thread(target=background_collector, daemon=True).start()

@app.get("/api/summary")
def summary():
    vm = psutil.virtual_memory()
    return {
        "total_mb": round(vm.total / 1048576, 1),
        "used_mb": round(vm.used / 1048576, 1),
        "available_mb": round(vm.available / 1048576, 1),
        "percent": vm.percent,
        "cpu_percent": psutil.cpu_percent(interval=0.2),
        "updated_at": datetime.now().isoformat(timespec="seconds")
    }

@app.get("/api/processes")
def processes():
    return collect_processes()[:100]

@app.get("/api/history")
def history(limit: int = 30):
    limit = max(1, min(limit, 300))
    with db_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM system_history ORDER BY id DESC LIMIT ?", (limit,)
        ).fetchall()
    return [dict(row) for row in reversed(rows)]

@app.get("/api/process-history/{pid}")
def process_history(pid: int, limit: int = 30):
    limit = max(1, min(limit, 300))
    with db_connection() as conn:
        rows = conn.execute(
            """SELECT recorded_at, pid, name, memory_mb, cpu_percent
               FROM process_history WHERE pid = ?
               ORDER BY id DESC LIMIT ?""", (pid, limit)
        ).fetchall()
    return [dict(row) for row in reversed(rows)]

@app.get("/api/simulation")
def simulation():
    # Illustrative values from the supplied class presentation, not live measurements.
    return [
        {"stage": "Power ON", "used_mb": 0, "note": "RAM starts empty in this simplified model."},
        {"stage": "BIOS / UEFI + POST", "used_mb": 0, "note": "Firmware checks hardware; it runs from firmware."},
        {"stage": "Bootloader", "used_mb": 50, "note": "A small boot program is copied into RAM."},
        {"stage": "Kernel loads", "used_mb": 1024, "note": "The operating system kernel and page tables load."},
        {"stage": "Services start", "used_mb": 2048, "note": "Background services and the login screen start."},
        {"stage": "Desktop ready", "used_mb": 4000, "note": "Startup applications launch and file cache fills spare RAM."}
    ]

@app.get("/api/health")
def health():
    return {"status": "ok", "database": str(DB_PATH.name)}

# Serve the website from the same FastAPI server.
FRONTEND_DIR = BASE_DIR.parent / "frontend"
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
