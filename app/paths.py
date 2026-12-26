from __future__ import annotations

import os
import sys


def is_frozen() -> bool:
    return bool(getattr(sys, "frozen", False))


def get_bundle_dir() -> str:
    """Read-only bundled assets root (static/, etc.). Works in dev and PyInstaller."""
    if is_frozen():
        return str(getattr(sys, "_MEIPASS", os.path.dirname(sys.executable)))
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def get_data_dir() -> str:
    """Persistent writable directory for alerts, paper trades, and local AI settings.
    Falls back to /tmp on read-only serverless runtimes such as Vercel."""
    if os.environ.get("VERCEL"):
        data_dir = os.path.join("/tmp", "chungkhoan_data")
        os.makedirs(data_dir, exist_ok=True)
        return data_dir

    if is_frozen():
        base = os.path.dirname(os.path.abspath(sys.executable))
    else:
        base = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    data_dir = os.path.join(base, "data")
    try:
        os.makedirs(data_dir, exist_ok=True)
        return data_dir
    except OSError:
        fallback = os.path.join("/tmp", "chungkhoan_data")
        os.makedirs(fallback, exist_ok=True)
        return fallback
