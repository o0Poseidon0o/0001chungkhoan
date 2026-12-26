from __future__ import annotations

import datetime as dt
import json
import os
import threading
import uuid
from typing import Any, Callable, Dict, List, Optional


def _now_vn_str() -> str:
    return (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%d/%m %H:%M:%S")


class PaperTradingEngine:
    """
    Persistent virtual Paper Trading engine ($10,000 demo capital).
    Lets beginners place simulated BUY/SELL trades from AI predictions,
    tracks live floating PnL against real market prices, and auto-triggers TP/SL.
    """

    def __init__(
        self,
        store_path: str = "data/paper_trades.json",
        default_balance: float = 10000.0,
    ) -> None:
        self._lock = threading.RLock()
        self._store_path = store_path
        self._initial_balance: float = default_balance
        self._trades: List[Dict[str, Any]] = []
        self._load()

    def _load(self) -> None:
        if not os.path.isfile(self._store_path):
            return
        try:
            with open(self._store_path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, dict):
                self._initial_balance = float(data.get("initial_balance", 10000.0))
                trades = data.get("trades", [])
                if isinstance(trades, list):
                    self._trades = trades
        except (OSError, json.JSONDecodeError, ValueError):
            self._trades = []

    def _save(self) -> None:
        parent = os.path.dirname(self._store_path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        payload = {
            "initial_balance": self._initial_balance,
            "trades": self._trades,
        }
        try:
            with open(self._store_path, "w", encoding="utf-8") as fh:
                json.dump(payload, fh, ensure_ascii=False, indent=2)
        except OSError:
            pass

    def open_trade(
        self,
        symbol: str,
        direction: str,
        entry_price: float,
        sl: float,
        tp1: float,
        tp2: Optional[float],
        lots: float,
        score: int,
        verdict_label: str,
        entry_tf: str = "M15",
        trend_tf: str = "H1",
        reason: str = "",
        digits: int = 2,
        tick_value: float = 1.0,
        tick_size: float = 0.01,
    ) -> Dict[str, Any]:
        dir_clean = direction.upper().strip()
        if dir_clean not in ("BUY", "SELL"):
            raise ValueError("Chiều lệnh phải là BUY hoặc SELL.")

        risk_dist = abs(entry_price - sl)
        if risk_dist <= 0:
            raise ValueError("Mức Stop Loss phải khác giá vào lệnh.")

        loss_per_lot = (risk_dist / max(tick_size, 1e-9)) * tick_value
        risk_usd = round(max(lots * loss_per_lot, 0.01), 2)

        trade = {
            "id": uuid.uuid4().hex[:8].upper(),
            "symbol": symbol.upper().strip(),
            "direction": dir_clean,
            "entry_tf": entry_tf,
            "trend_tf": trend_tf,
            "verdict_label": verdict_label,
            "score": int(score),
            "digits": int(digits),
            "tick_value": float(tick_value),
            "tick_size": float(tick_size),
            "entry_price": round(float(entry_price), digits),
            "current_price": round(float(entry_price), digits),
            "sl": round(float(sl), digits),
            "tp1": round(float(tp1), digits),
            "tp2": round(float(tp2), digits) if tp2 is not None else None,
            "lots": round(float(lots), 2),
            "risk_usd": risk_usd,
            "pnl_usd": 0.0,
            "r_multiple": 0.0,
            "progress_pct": 0.0,  # -100 = at SL, 0 = at Entry, +100 = at TP1
            "status": "OPEN",  # OPEN | WIN | LOSS | CLOSED_MANUAL
            "close_reason": "",
            "opened_at_vn": _now_vn_str(),
            "closed_at_vn": None,
            "reason": reason,
        }
        with self._lock:
            self._trades.insert(0, trade)
            self._trades = self._trades[:100]
            self._save()
        return dict(trade)

    def has_open_trade(self, symbol: str) -> bool:
        sym = symbol.upper().strip()
        with self._lock:
            return any(t["status"] == "OPEN" and t["symbol"] == sym for t in self._trades)

    def _eval_trade_price(self, t: Dict[str, Any], bid: float, ask: float) -> bool:
        """Update floating PnL and auto-trigger TP1 / SL if reached. Returns True if state changed."""
        if t["status"] != "OPEN":
            return False

        digits = int(t.get("digits", 2))
        direction = t["direction"]
        # Exit price for BUY is Bid; exit price for SELL is Ask
        mark = round(bid if direction == "BUY" else ask, digits)
        t["current_price"] = mark

        entry = float(t["entry_price"])
        sl = float(t["sl"])
        tp1 = float(t["tp1"])
        risk_dist = max(abs(entry - sl), 1e-9)
        tp_dist = max(abs(tp1 - entry), 1e-9)
        tick_size = max(float(t.get("tick_size", 0.01)), 1e-9)
        tick_value = float(t.get("tick_value", 1.0))
        lots = float(t.get("lots", 0.01))

        diff = (mark - entry) if direction == "BUY" else (entry - mark)
        ticks = diff / tick_size
        pnl = round(ticks * tick_value * lots, 2)
        r_mult = round(diff / risk_dist, 2)

        if diff >= 0:
            prog = min(100.0, round((diff / tp_dist) * 100.0, 1))
        else:
            prog = max(-100.0, round((diff / risk_dist) * 100.0, 1))

        t["pnl_usd"] = pnl
        t["r_multiple"] = r_mult
        t["progress_pct"] = prog

        # Auto-close on TP1 or SL
        if (direction == "BUY" and mark >= tp1) or (direction == "SELL" and mark <= tp1):
            t["status"] = "WIN"
            t["close_reason"] = "Chạm mục tiêu Chốt lời (TP1) — Dự báo ĐÚNG!"
            t["closed_at_vn"] = _now_vn_str()
            t["progress_pct"] = 100.0
            return True

        if (direction == "BUY" and mark <= sl) or (direction == "SELL" and mark >= sl):
            t["status"] = "LOSS"
            t["close_reason"] = "Chạm Cắt lỗ (SL) — Dự báo SAI, SL đã bảo vệ vốn."
            t["closed_at_vn"] = _now_vn_str()
            t["progress_pct"] = -100.0
            return True

        return False

    def sync_prices(self, price_fetcher: Callable[[str], Optional[Dict[str, Any]]]) -> Dict[str, Any]:
        """Fetch live quotes for all open trades, update PnL/SL/TP, and return portfolio report."""
        with self._lock:
            open_syms = sorted({t["symbol"] for t in self._trades if t["status"] == "OPEN"})

        quotes: Dict[str, Dict[str, Any]] = {}
        for sym in open_syms:
            try:
                q = price_fetcher(sym)
                if q and "bid" in q and "ask" in q:
                    quotes[sym] = q
            except Exception:
                continue

        with self._lock:
            changed = False
            for t in self._trades:
                if t["status"] == "OPEN" and t["symbol"] in quotes:
                    q = quotes[t["symbol"]]
                    if self._eval_trade_price(t, float(q["bid"]), float(q["ask"])):
                        changed = True
            if changed or quotes:
                self._save()
            return self.get_report()

    def close_trade(
        self,
        trade_id: str,
        bid: Optional[float] = None,
        ask: Optional[float] = None,
    ) -> Optional[Dict[str, Any]]:
        tid = trade_id.upper().strip()
        with self._lock:
            for t in self._trades:
                if t["id"] == tid and t["status"] == "OPEN":
                    if bid is not None and ask is not None:
                        self._eval_trade_price(t, float(bid), float(ask))
                    if t["status"] == "OPEN":
                        pnl = float(t["pnl_usd"])
                        t["status"] = "WIN" if pnl > 0 else "LOSS" if pnl < 0 else "CLOSED_MANUAL"
                        t["close_reason"] = (
                            f"Chốt tay có lãi (+${pnl:.2f})"
                            if pnl > 0
                            else f"Chốt tay cắt lỗ (${pnl:.2f})"
                            if pnl < 0
                            else "Chốt tay hòa vốn ($0.00)"
                        )
                        t["closed_at_vn"] = _now_vn_str()
                    self._save()
                    return dict(t)
        return None

    def reset(self, initial_balance: float = 10000.0) -> Dict[str, Any]:
        with self._lock:
            self._initial_balance = max(100.0, float(initial_balance))
            self._trades = []
            self._save()
            return self.get_report()

    def get_report(self) -> Dict[str, Any]:
        with self._lock:
            open_list = [t for t in self._trades if t["status"] == "OPEN"]
            closed_list = [t for t in self._trades if t["status"] != "OPEN"]
            wins = [t for t in closed_list if t["status"] == "WIN"]
            losses = [t for t in closed_list if t["status"] == "LOSS"]

            realized_pnl = round(sum(float(t["pnl_usd"]) for t in closed_list), 2)
            floating_pnl = round(sum(float(t["pnl_usd"]) for t in open_list), 2)
            balance = round(self._initial_balance + realized_pnl, 2)
            equity = round(balance + floating_pnl, 2)
            total_return_pct = round(((equity - self._initial_balance) / max(self._initial_balance, 1.0)) * 100.0, 2)
            win_rate = round((len(wins) / len(closed_list)) * 100.0, 1) if closed_list else None

            # Automatic plain-Vietnamese portfolio commentary
            insights: List[str] = []
            if not self._trades:
                insights.append(
                    "Chưa có lệnh giả lập nào. Bấm nút '⚡ Tự động mở lệnh mẫu theo tín hiệu mạnh' hoặc bấm '🧪 Giả lập vào lệnh này' trên bất kỳ biểu đồ nào để bắt đầu kiểm chứng dự báo trực tiếp."
                )
            else:
                if open_list:
                    in_profit = sum(1 for t in open_list if float(t["pnl_usd"]) > 0)
                    in_loss = sum(1 for t in open_list if float(t["pnl_usd"]) < 0)
                    insights.append(
                        f"Đang theo dõi {len(open_list)} lệnh giả lập trực tiếp: {in_profit} lệnh đang XANH (đúng hướng), "
                        f"{in_loss} lệnh đang ĐỎ (ngược tạm thời) — tổng lời/lỗ tạm tính: {floating_pnl:+.2f}$."
                    )
                    best = max(open_list, key=lambda x: float(x["r_multiple"]))
                    worst = min(open_list, key=lambda x: float(x["r_multiple"]))
                    insights.append(
                        f"Lệnh chạy tốt nhất hiện tại: {best['symbol']} ({best['direction']}, {best['pnl_usd']:+.2f}$ | {best['r_multiple']:+.2f}R). "
                        f"Lệnh cần chú ý: {worst['symbol']} ({worst['direction']}, {worst['pnl_usd']:+.2f}$ | {worst['r_multiple']:+.2f}R)."
                    )
                if closed_list:
                    insights.append(
                        f"Đã chốt {len(closed_list)} lệnh: ĐÚNG {len(wins)} • SAI {len(losses)} (Tỷ lệ đúng: {win_rate}%), "
                        f"lời/lỗ đã chốt: {realized_pnl:+.2f}$."
                    )
                insights.append(
                    "Mẹo theo dõi: Hệ thống sẽ tự động cập nhật giá live mỗi 5 giây và tự chốt Thắng (chạm TP1) hoặc Thua (chạm SL) — bạn không cần canh tay."
                )

            return {
                "summary": {
                    "initial_balance": round(self._initial_balance, 2),
                    "balance": balance,
                    "equity": equity,
                    "realized_pnl": realized_pnl,
                    "floating_pnl": floating_pnl,
                    "total_return_pct": total_return_pct,
                    "total_trades": len(self._trades),
                    "open_count": len(open_list),
                    "closed_count": len(closed_list),
                    "wins": len(wins),
                    "losses": len(losses),
                    "win_rate": win_rate,
                },
                "insights": insights,
                "trades": [dict(t) for t in self._trades],
            }
