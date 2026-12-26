from __future__ import annotations

import datetime as dt
import json
import os
import threading
import uuid
from typing import Any, Dict, List, Optional


class AlertManager:
    """Tracks actionable signal transitions and persists alert history."""

    ACTIONABLE = {"STRONG_BUY", "BUY", "SELL", "STRONG_SELL"}

    def __init__(self, store_path: str = "data/alerts.json", max_items: int = 80) -> None:
        self._lock = threading.RLock()
        self._store_path = store_path
        self._max_items = max_items
        self._alerts: List[Dict[str, Any]] = []
        self._last_key_by_stream: Dict[str, str] = {}
        self._load()

    def _load(self) -> None:
        if not os.path.isfile(self._store_path):
            return
        try:
            with open(self._store_path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, list):
                self._alerts = data[: self._max_items]
        except (OSError, json.JSONDecodeError):
            self._alerts = []

    def _save(self) -> None:
        parent = os.path.dirname(self._store_path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        try:
            with open(self._store_path, "w", encoding="utf-8") as fh:
                json.dump(self._alerts[: self._max_items], fh, ensure_ascii=False, indent=2)
        except OSError:
            pass

    def evaluate(self, analysis: Dict[str, Any], is_demo: bool = False) -> Optional[Dict[str, Any]]:
        """
        Record a new alert when an actionable signal appears on a new candle bar
        or transitions/upgrades from the previous verdict.
        """
        verdict = str(analysis.get("verdict", "NEUTRAL"))
        if verdict not in self.ACTIONABLE:
            return None

        symbol = str(analysis.get("symbol", "XAUUSD"))
        entry_tf = str(analysis.get("entry_tf", "M15"))
        trend_tf = str(analysis.get("trend_tf", "H1"))
        bar_time = int(analysis.get("last_closed_bar_time", 0))
        stream_key = f"{symbol}|{entry_tf}|{trend_tf}|{'demo' if is_demo else 'live'}"
        dedup_key = f"{bar_time}|{verdict}"

        with self._lock:
            if self._last_key_by_stream.get(stream_key) == dedup_key:
                return None
            self._last_key_by_stream[stream_key] = dedup_key

            plan = analysis.get("trade_plan", {})
            now_vn = dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)
            top_reasons = [
                r["text"]
                for r in analysis.get("reasons", [])
                if r.get("type") in ("bullish", "bearish")
            ][:3]

            alert = {
                "id": uuid.uuid4().hex[:10],
                "timestamp": int(dt.datetime.now(dt.timezone.utc).timestamp()),
                "time_vn": now_vn.strftime("%H:%M:%S %d/%m"),
                "symbol": symbol,
                "entry_tf": entry_tf,
                "trend_tf": trend_tf,
                "verdict": verdict,
                "verdict_label": analysis.get("verdict_label", verdict),
                "score": int(analysis.get("score", 0)),
                "entry": plan.get("entry"),
                "sl": plan.get("sl"),
                "tp1": plan.get("tp1"),
                "tp2": plan.get("tp2"),
                "is_demo": is_demo,
                "summary": " • ".join(top_reasons) if top_reasons else plan.get("note", ""),
            }
            self._alerts.insert(0, alert)
            self._alerts = self._alerts[: self._max_items]
            self._save()
            return alert

    def list_alerts(self, limit: int = 30) -> List[Dict[str, Any]]:
        with self._lock:
            return list(self._alerts[:limit])

    def clear(self) -> None:
        with self._lock:
            self._alerts = []
            self._last_key_by_stream = {}
            self._save()
