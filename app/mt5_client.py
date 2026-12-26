from __future__ import annotations

import os
import subprocess
import threading
import time
from typing import Any, Dict, List, Optional

import pandas as pd

from app.config import COMMON_MT5_PATHS, GOLD_SYMBOL_CANDIDATES

try:
    import MetaTrader5 as mt5  # type: ignore

    MT5_PACKAGE_AVAILABLE = True
except ImportError:
    mt5 = None
    MT5_PACKAGE_AVAILABLE = False


def _is_mt5_process_running() -> bool:
    """Fast check (<50ms) whether terminal64.exe is currently running on Windows."""
    try:
        out = subprocess.check_output(
            ["tasklist", "/FI", "IMAGENAME eq terminal64.exe", "/NH"],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=2,
        )
        return "terminal64.exe" in out.lower()
    except Exception:
        return False


def _get_tf_map() -> Dict[str, int]:
    if not MT5_PACKAGE_AVAILABLE or mt5 is None:
        return {}
    return {
        "M1": mt5.TIMEFRAME_M1,
        "M5": mt5.TIMEFRAME_M5,
        "M15": mt5.TIMEFRAME_M15,
        "M30": mt5.TIMEFRAME_M30,
        "H1": mt5.TIMEFRAME_H1,
        "H4": mt5.TIMEFRAME_H4,
        "D1": mt5.TIMEFRAME_D1,
    }


def find_mt5_terminal_path() -> Optional[str]:
    """Locate an installed MetaTrader 5 terminal64.exe on Windows (fast check)."""
    for path in COMMON_MT5_PATHS:
        if os.path.isfile(path):
            return path

    # Check MetaQuotes AppData origin.txt (finds custom install drives too)
    appdata = os.environ.get("APPDATA", "")
    mq_dir = os.path.join(appdata, "MetaQuotes", "Terminal")
    if os.path.isdir(mq_dir):
        try:
            for entry in os.listdir(mq_dir):
                origin_file = os.path.join(mq_dir, entry, "origin.txt")
                if os.path.isfile(origin_file):
                    for enc in ("utf-16", "utf-8", "cp1252"):
                        try:
                            with open(origin_file, "r", encoding=enc) as fh:
                                install_dir = fh.read().strip().strip("\ufeff")
                            candidate = os.path.join(install_dir, "terminal64.exe")
                            if os.path.isfile(candidate):
                                return candidate
                            break
                        except (UnicodeError, OSError):
                            continue
        except OSError:
            pass

    for root in (r"C:\Program Files", r"C:\Program Files (x86)"):
        if not os.path.isdir(root):
            continue
        try:
            for entry in os.listdir(root):
                low = entry.lower()
                if "metatrader" in low or "exness" in low:
                    candidate = os.path.join(root, entry, "terminal64.exe")
                    if os.path.isfile(candidate):
                        return candidate
        except OSError:
            continue
    return None


class MT5ReadOnlyClient:
    """
    Thread-safe, strictly READ-ONLY MetaTrader 5 market data client.
    Never invokes order_send or any account-mutating API.
    """

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._connect_lock = threading.Lock()
        self._connected: bool = False
        self._last_error: str = ""
        self._terminal_path: Optional[str] = find_mt5_terminal_path()
        self._resolved_gold: Optional[str] = None
        self._last_attempt_ts: float = 0.0

    @property
    def is_connected(self) -> bool:
        return self._connected

    def connect(
        self, terminal_path: Optional[str] = None, force: bool = True
    ) -> Dict[str, Any]:
        if not self._connect_lock.acquire(blocking=False):
            return self.get_status()
        try:
            now = time.time()
            if not force and not self._connected and (now - self._last_attempt_ts) < 60.0:
                return self.get_status()
            self._last_attempt_ts = now

            if not MT5_PACKAGE_AVAILABLE or mt5 is None:
                self._connected = False
                self._last_error = (
                    "Chưa cài gói Python `MetaTrader5`. Hãy chạy `pip install MetaTrader5`."
                )
                return self.get_status()

            detected_path = terminal_path or find_mt5_terminal_path()
            running = _is_mt5_process_running()
            self._terminal_path = detected_path

            # Avoid 60-second MT5 IPC timeout when MT5 is not running
            if not detected_path and not running:
                self._connected = False
                self._last_error = (
                    "Chưa tìm thấy phần mềm Exness MetaTrader 5 trên máy. "
                    "Hãy tải & cài `exness5setup.exe`, mở MT5 và đăng nhập tài khoản trước."
                )
                return self.get_status()

            if not running:
                self._connected = False
                self._last_error = (
                    f"Đã tìm thấy MT5 tại {detected_path} nhưng phần mềm hiện chưa chạy. "
                    "Hãy mở MetaTrader 5 và đăng nhập tài khoản Exness, sau đó bấm 'Kết nối lại MT5'."
                )
                return self.get_status()

            initialized = False
            if detected_path:
                initialized = bool(mt5.initialize(path=detected_path, timeout=5000))
            if not initialized:
                initialized = bool(mt5.initialize(timeout=5000))

            if not initialized:
                err = mt5.last_error()
                self._connected = False
                self._last_error = (
                    f"Không kết nối được tới MT5 ({err}). "
                    "Hãy đảm bảo phần mềm MetaTrader 5 đang mở và đã đăng nhập tài khoản Exness."
                )
                return self.get_status()

            with self._lock:
                term_info = mt5.terminal_info()
                acc_info = mt5.account_info()
                if acc_info is None:
                    self._connected = False
                    self._last_error = (
                        "MT5 đã mở nhưng chưa đăng nhập tài khoản giao dịch. "
                        "Vào File -> Login to Trade Account trong MT5 để đăng nhập Exness."
                    )
                    return self.get_status()

                self._connected = True
                self._last_error = ""
                if term_info is not None and getattr(term_info, "path", None):
                    self._terminal_path = term_info.path

                self._resolved_gold = self._resolve_symbol_unlocked("XAUUSD")
            return self.get_status()
        finally:
            self._connect_lock.release()

    def ensure_connected(self) -> bool:
        if not MT5_PACKAGE_AVAILABLE or mt5 is None:
            self._connected = False
            return False
        if self._connected:
            with self._lock:
                if mt5.terminal_info() is not None and mt5.account_info() is not None:
                    return True
                self._connected = False
        self.connect(force=False)
        return self._connected

    def shutdown(self) -> None:
        with self._lock:
            if MT5_PACKAGE_AVAILABLE and mt5 is not None and self._connected:
                mt5.shutdown()
            self._connected = False

    def get_account_info(self) -> Optional[Dict[str, Any]]:
        if not self._connected or mt5 is None:
            return None
        with self._lock:
            if not self._connected:
                return None
            info = mt5.account_info()
            if info is None:
                return None
            trade_mode_map = {
                getattr(mt5, "ACCOUNT_TRADE_MODE_DEMO", 0): "DEMO",
                getattr(mt5, "ACCOUNT_TRADE_MODE_CONTEST", 1): "CONTEST",
                getattr(mt5, "ACCOUNT_TRADE_MODE_REAL", 2): "REAL",
            }
            return {
                "login": int(info.login),
                "server": str(info.server),
                "company": str(info.company),
                "name": str(info.name),
                "trade_mode": trade_mode_map.get(info.trade_mode, "UNKNOWN"),
                "balance": round(float(info.balance), 2),
                "equity": round(float(info.equity), 2),
                "profit": round(float(info.profit), 2),
                "leverage": int(info.leverage),
                "currency": str(info.currency),
            }

    def get_status(self) -> Dict[str, Any]:
        account = self.get_account_info() if self._connected else None
        tpath = self._terminal_path
        return {
            "package_available": MT5_PACKAGE_AVAILABLE,
            "terminal_installed": tpath is not None,
            "terminal_path": tpath,
            "connected": self._connected,
            "read_only": True,
            "error": self._last_error,
            "account": account,
            "default_symbol": self._resolved_gold or "XAUUSDm",
            "timestamp": int(time.time()),
        }

    def _resolve_symbol_unlocked(self, requested: str = "XAUUSD") -> Optional[str]:
        if mt5 is None:
            return None
        req = (requested or "XAUUSD").strip()

        # 1. Exact match first
        exact = mt5.symbol_info(req)
        if exact is not None:
            mt5.symbol_select(exact.name, True)
            return str(exact.name)

        # 2. If requesting Gold/XAUUSD, check known Exness candidates in order
        if req.upper().startswith("XAU") or req.upper().startswith("GOLD"):
            for cand in GOLD_SYMBOL_CANDIDATES:
                info = mt5.symbol_info(cand)
                if info is not None:
                    mt5.symbol_select(info.name, True)
                    return str(info.name)

        # 3. Wildcard lookup from broker symbols
        matches = mt5.symbols_get(f"*{req}*") or []
        if not matches and req.upper().startswith("XAU"):
            matches = mt5.symbols_get("*GOLD*") or []
        if not matches:
            return None

        # Prefer visible symbols, shortest name (e.g., XAUUSDm before exotic crosses)
        matches_sorted = sorted(
            matches,
            key=lambda s: (0 if s.visible else 1, len(s.name), s.name),
        )
        chosen = matches_sorted[0].name
        mt5.symbol_select(chosen, True)
        return str(chosen)

    def resolve_symbol(self, requested: str = "XAUUSD") -> Optional[str]:
        with self._lock:
            if not self.ensure_connected():
                return None
            return self._resolve_symbol_unlocked(requested)

    def search_symbols(self, query: str = "XAU", limit: int = 25) -> List[Dict[str, Any]]:
        with self._lock:
            if not self.ensure_connected() or mt5 is None:
                return []
            q = (query or "").strip()
            pattern = f"*{q}*" if q else "*"
            symbols = mt5.symbols_get(pattern) or []
            symbols_sorted = sorted(
                symbols,
                key=lambda s: (
                    0 if s.name.upper().startswith("XAU") else 1,
                    0 if s.visible else 1,
                    len(s.name),
                    s.name,
                ),
            )
            results: List[Dict[str, Any]] = []
            for s in symbols_sorted[:limit]:
                results.append(
                    {
                        "name": str(s.name),
                        "description": str(getattr(s, "description", "")),
                        "path": str(getattr(s, "path", "")),
                        "visible": bool(s.visible),
                        "digits": int(s.digits),
                    }
                )
            return results

    def get_tick(self, symbol: str) -> Optional[Dict[str, Any]]:
        with self._lock:
            if not self.ensure_connected() or mt5 is None:
                return None
            resolved = self._resolve_symbol_unlocked(symbol)
            if not resolved:
                return None
            mt5.symbol_select(resolved, True)
            info = mt5.symbol_info(resolved)
            tick = mt5.symbol_info_tick(resolved)
            if info is None or tick is None:
                return None

            point = float(info.point) if info.point else 0.01
            digits = int(info.digits)
            bid = round(float(tick.bid), digits)
            ask = round(float(tick.ask), digits)
            spread_price = round(max(ask - bid, 0.0), digits)
            spread_points = int(round(spread_price / point)) if point > 0 else int(info.spread)

            return {
                "symbol": resolved,
                "bid": bid,
                "ask": ask,
                "spread_points": spread_points,
                "spread_price": spread_price,
                "digits": digits,
                "point": point,
                "time": int(tick.time),
                "contract_size": float(getattr(info, "trade_contract_size", 100.0) or 100.0),
                "tick_value": float(getattr(info, "trade_tick_value", 1.0) or 1.0),
                "tick_size": float(getattr(info, "trade_tick_size", point) or point),
                "volume_min": float(getattr(info, "volume_min", 0.01) or 0.01),
                "volume_max": float(getattr(info, "volume_max", 200.0) or 200.0),
                "volume_step": float(getattr(info, "volume_step", 0.01) or 0.01),
            }

    def get_rates(
        self, symbol: str, tf_name: str = "M15", count: int = 300
    ) -> Optional[pd.DataFrame]:
        with self._lock:
            if not self.ensure_connected() or mt5 is None:
                return None
            tf_map = _get_tf_map()
            mt5_tf = tf_map.get(tf_name.upper())
            if mt5_tf is None:
                raise ValueError(f"Unsupported timeframe: {tf_name}")

            resolved = self._resolve_symbol_unlocked(symbol)
            if not resolved:
                return None
            mt5.symbol_select(resolved, True)

            rates = mt5.copy_rates_from_pos(resolved, mt5_tf, 0, count)
            if rates is None or len(rates) == 0:
                return None

            df = pd.DataFrame(rates)
            # Keep clean OHLCV columns
            keep_cols = ["time", "open", "high", "low", "close", "tick_volume"]
            for col in keep_cols:
                if col not in df.columns:
                    df[col] = 0
            df = df[keep_cols].copy()
            df["time"] = df["time"].astype("int64")
            return df
