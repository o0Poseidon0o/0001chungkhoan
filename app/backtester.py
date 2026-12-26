from __future__ import annotations

import datetime as dt
import math
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.analyzer import calculate_lot_size, get_trading_session
from app.config import AnalysisConfig, DEFAULT_CONFIG, TIMEFRAME_MINUTES
from app.indicators import compute_indicators


def _fmt_vn(ts: int) -> str:
    d = dt.datetime.fromtimestamp(int(ts), dt.timezone.utc) + dt.timedelta(hours=7)
    return d.strftime("%d/%m %H:%M")


def _score_htf_row(row: Any, prev: Any, live_close: float) -> Dict[str, Any]:
    ema20 = float(row.ema20)
    ema50 = float(row.ema50)
    ema200 = float(row.ema200)
    rsi = float(row.rsi)
    macd = float(row.macd)
    macd_sig = float(row.macd_signal)
    macd_hist = float(row.macd_hist)
    prev_hist = float(prev.macd_hist)

    score = 0
    if live_close > ema20 > ema50 > ema200:
        score += 20
    elif live_close < ema20 < ema50 < ema200:
        score -= 20
    elif live_close > ema50 and ema20 > ema50:
        score += 13
    elif live_close < ema50 and ema20 < ema50:
        score -= 13
    elif live_close > ema200:
        score += 5
    elif live_close < ema200:
        score -= 5

    if macd > macd_sig and macd_hist >= prev_hist:
        score += 8
    elif macd > macd_sig:
        score += 4
    elif macd < macd_sig and macd_hist <= prev_hist:
        score -= 8
    elif macd < macd_sig:
        score -= 4

    if rsi >= 56:
        score += 7
    elif rsi >= 50:
        score += 3
    elif rsi <= 44:
        score -= 7
    elif rsi < 50:
        score -= 3

    score = max(-35, min(35, score))
    if score >= 12:
        bias = "BULLISH"
    elif score <= -12:
        bias = "BEARISH"
    else:
        bias = "SIDEWAYS"
    return {"bias": bias, "score": score}


def _causal_candle_score(c: Any, p: Any, atr: float) -> tuple[int, str]:
    o, h, l, cl = float(c.open), float(c.high), float(c.low), float(c.close)
    po, pcl = float(p.open), float(p.close)
    rng = max(h - l, 1e-9)
    body = abs(cl - o)
    upper_wick = h - max(o, cl)
    lower_wick = min(o, cl) - l
    body_ratio = body / rng

    if pcl < po and cl > o and cl >= po and o <= pcl and body > abs(pcl - po) * 1.05:
        return 9, "Nhấn chìm tăng"
    if pcl > po and cl < o and cl <= po and o >= pcl and body > abs(pcl - po) * 1.05:
        return -9, "Nhấn chìm giảm"
    if lower_wick >= max(body * 2.0, rng * 0.55) and upper_wick <= rng * 0.25 and rng >= atr * 0.5:
        return 8, "Pin Bar rút chân dưới"
    if upper_wick >= max(body * 2.0, rng * 0.55) and lower_wick <= rng * 0.25 and rng >= atr * 0.5:
        return -8, "Pin Bar rút chân trên"
    if body_ratio >= 0.68 and rng >= atr * 1.05:
        if cl > o:
            return 6, "Nến thân đặc tăng mạnh"
        if cl < o:
            return -6, "Nến thân đặc giảm mạnh"
    return 0, ""


def _precompute_confirmed_pivots(
    highs: np.ndarray, lows: np.ndarray, w: int = 5
) -> tuple[List[tuple[int, float]], List[tuple[int, float]]]:
    """
    Identify swing highs/lows and record their CONFIRMATION bar index (p + w)
    so a pivot at index p is NEVER visible before bar p + w (zero look-ahead).
    """
    n = len(highs)
    swing_highs: List[tuple[int, float]] = []
    swing_lows: List[tuple[int, float]] = []
    for i in range(w, n - w):
        hs = highs[i - w : i + w + 1]
        ls = lows[i - w : i + w + 1]
        if highs[i] == np.max(hs) and np.sum(hs == highs[i]) == 1:
            swing_highs.append((i + w, float(highs[i])))
        if lows[i] == np.min(ls) and np.sum(ls == lows[i]) == 1:
            swing_lows.append((i + w, float(lows[i])))
    return swing_highs, swing_lows


def _nearest_causal_sr(
    bar_idx: int,
    price: float,
    atr: float,
    swing_highs: List[tuple[int, float]],
    swing_lows: List[tuple[int, float]],
    lookback: int = 200,
) -> tuple[Optional[float], Optional[float]]:
    min_confirm = max(0, bar_idx - lookback)
    sup_candidates = [val for conf, val in swing_lows if min_confirm <= conf <= bar_idx and val < price]
    res_candidates = [val for conf, val in swing_highs if min_confirm <= conf <= bar_idx and val > price]
    nearest_sup = max(sup_candidates) if sup_candidates else None
    nearest_res = min(res_candidates) if res_candidates else None
    return nearest_sup, nearest_res


def _simulate_core(
    edf: pd.DataFrame,
    tdf: pd.DataFrame,
    tick: Dict[str, Any],
    entry_tf: str,
    trend_tf: str,
    initial_balance: float,
    risk_pct: float,
    min_score: int,
    tp_rr: float,
    cfg: AnalysisConfig,
) -> Dict[str, Any]:
    digits = int(tick.get("digits", 2))
    point = float(tick.get("point", 10 ** (-digits)))
    spread_price = max(float(tick.get("spread_price", point * 15)), point * 2)
    half_spread = spread_price / 2.0
    tick_value = float(tick.get("tick_value", 1.0))
    tick_size = float(tick.get("tick_size", point))
    vol_min = float(tick.get("volume_min", 0.01))
    vol_max = float(tick.get("volume_max", 200.0))
    vol_step = float(tick.get("volume_step", 0.01))

    e_rows = list(edf.itertuples(index=False))
    t_rows = list(tdf.itertuples(index=False))
    t_times = np.array([int(r.time) for r in t_rows], dtype=np.int64)
    htf_step_sec = TIMEFRAME_MINUTES.get(trend_tf, 60) * 60

    highs = edf["high"].astype(float).to_numpy()
    lows = edf["low"].astype(float).to_numpy()
    swing_highs, swing_lows = _precompute_confirmed_pivots(highs, lows, w=cfg.sr_pivot_window)

    n = len(e_rows)
    start_idx = max(60, min(205, n - 40))

    balance = float(initial_balance)
    peak_balance = balance
    max_dd_pct = 0.0

    trades: List[Dict[str, Any]] = []
    equity_curve: List[Dict[str, Any]] = [
        {
            "trade_no": 0,
            "time_vn": _fmt_vn(int(e_rows[start_idx].time)) if start_idx < n else "",
            "equity": round(balance, 2),
        }
    ]

    i = start_idx
    trade_id = 0

    while i < n - 2:
        c = e_rows[i]      # Closed decision candle
        prev = e_rows[i - 1]
        nxt = e_rows[i + 1]  # Execution candle (strictly next bar open -> zero look-ahead)

        bar_ts = int(c.time)
        # Find latest strictly CLOSED HTF candle (htf_open + htf_duration <= bar_ts)
        htf_idx = int(np.searchsorted(t_times + htf_step_sec, bar_ts, side="right")) - 1
        if htf_idx < 3:
            i += 1
            continue

        htf_res = _score_htf_row(t_rows[htf_idx], t_rows[htf_idx - 1], float(c.close))

        mid = float(c.close)
        ema20 = float(c.ema20)
        ema50 = float(c.ema50)
        ema200 = float(c.ema200)
        rsi = float(c.rsi)
        prev_rsi = float(prev.rsi)
        macd = float(c.macd)
        macd_sig = float(c.macd_signal)
        macd_hist = float(c.macd_hist)
        prev_hist = float(prev.macd_hist)
        atr = max(float(c.atr), point * 5.0, 1e-6)

        # Component 2: M15 EMA Structure
        m15_trend = 0
        if mid > ema20 > ema50 > ema200:
            m15_trend += 18
        elif mid < ema20 < ema50 < ema200:
            m15_trend -= 18
        elif mid > ema50 and ema20 > ema50:
            m15_trend += 12
        elif mid < ema50 and ema20 < ema50:
            m15_trend -= 12

        dist_atr = (mid - ema20) / atr
        if m15_trend > 0:
            if -0.4 <= dist_atr <= 0.9:
                m15_trend += 7
            elif dist_atr > 2.3:
                m15_trend -= 7
        elif m15_trend < 0:
            if -0.9 <= dist_atr <= 0.4:
                m15_trend -= 7
            elif dist_atr < -2.3:
                m15_trend += 7
        m15_trend = max(-25, min(25, m15_trend))

        # Component 3: Momentum
        mom = 0
        if 52 <= rsi <= 68:
            mom += 8
        elif rsi > 74:
            mom -= 6
        elif rsi < 30 and rsi > prev_rsi:
            mom += 6
        elif 32 <= rsi <= 48:
            mom -= 8
        elif rsi < 26:
            mom += 6
        elif rsi > 70 and rsi < prev_rsi:
            mom -= 6

        bull_cross = macd > macd_sig and float(prev.macd) <= float(prev.macd_signal)
        bear_cross = macd < macd_sig and float(prev.macd) >= float(prev.macd_signal)
        if bull_cross:
            mom += 12
        elif bear_cross:
            mom -= 12
        elif macd > macd_sig and macd_hist > prev_hist:
            mom += 9
        elif macd < macd_sig and macd_hist < prev_hist:
            mom -= 9
        elif macd > macd_sig:
            mom += 4
        elif macd < macd_sig:
            mom -= 4
        mom = max(-20, min(20, mom))

        # Component 4: Causal S/R + Closed Candle Pattern
        sr_pa = 0
        nearest_sup, nearest_res = _nearest_causal_sr(i, mid, atr, swing_highs, swing_lows)
        if nearest_sup is not None and (mid - nearest_sup) / atr <= 1.0:
            sr_pa += 8
        if nearest_res is not None and (nearest_res - mid) / atr <= 1.0:
            sr_pa -= 8
        pat_score, pat_name = _causal_candle_score(c, prev, atr)
        sr_pa = max(-20, min(20, sr_pa + pat_score))

        m15_dir = m15_trend + mom
        m15_total = m15_dir + sr_pa
        raw_score = htf_res["score"] + m15_total

        counter_trend = (
            (htf_res["bias"] == "BULLISH" and (m15_total <= -10 or m15_dir <= -12))
            or (htf_res["bias"] == "BEARISH" and (m15_total >= 10 or m15_dir >= 12))
        )
        if counter_trend:
            raw_score = int(round(raw_score * 0.55))

        utc_bar = dt.datetime.fromtimestamp(bar_ts, dt.timezone.utc)
        session = get_trading_session(utc_bar)
        if session["code"] == "ROLLOVER":
            raw_score = int(round(raw_score * 0.6))

        score = max(-100, min(100, int(raw_score)))

        if abs(score) < min_score:
            i += 1
            continue

        direction = "BUY" if score > 0 else "SELL"
        signal_label = (
            "MUA MẠNH" if score >= cfg.strong_threshold
            else "ƯU TIÊN MUA" if score > 0
            else "BÁN MẠNH" if score <= -cfg.strong_threshold
            else "ƯU TIÊN BÁN"
        )

        # Simulate realistic entry at next bar open + half-spread
        raw_open = float(nxt.open)
        min_floor = max(point * 10.0, raw_open * 0.0004)
        min_sl_dist = max(atr * 1.1, min_floor)
        base_sl_dist = max(atr * cfg.sl_atr_mult, min_floor * 1.35)
        max_sl_dist = max(atr * 2.4, min_floor * 2.5)

        if direction == "BUY":
            entry_price = round(raw_open + half_spread, digits)
            sl = round(entry_price - base_sl_dist, digits)
            if nearest_sup is not None:
                struct_sl = round(nearest_sup - atr * 0.35, digits)
                if min_sl_dist <= (entry_price - struct_sl) <= max_sl_dist:
                    sl = struct_sl
            risk_dist = max(round(entry_price - sl, digits), point * 5.0)
            tp = round(entry_price + risk_dist * tp_rr, digits)
        else:
            entry_price = round(raw_open - half_spread, digits)
            sl = round(entry_price + base_sl_dist, digits)
            if nearest_res is not None:
                struct_sl = round(nearest_res + atr * 0.35, digits)
                if min_sl_dist <= (struct_sl - entry_price) <= max_sl_dist:
                    sl = struct_sl
            risk_dist = max(round(sl - entry_price, digits), point * 5.0)
            tp = round(entry_price - risk_dist * tp_rr, digits)

        sizing = calculate_lot_size(
            balance=balance,
            risk_pct=risk_pct,
            risk_price_distance=risk_dist,
            tick_value=tick_value,
            tick_size=tick_size,
            volume_min=vol_min,
            volume_max=vol_max,
            volume_step=vol_step,
        )
        lots = float(sizing["lots"])
        risk_usd = max(float(sizing["actual_risk_usd"]), 0.01)

        # Walk forward bar-by-bar to check outcome (conservative: SL wins ties inside same bar)
        exit_idx = n - 1
        exit_price = round(float(e_rows[-1].close), digits)
        status = "OPEN"
        r_mult = 0.0

        for j in range(i + 1, n):
            b = e_rows[j]
            bh = float(b.high)
            bl = float(b.low)
            if direction == "BUY":
                hit_sl = bl <= sl
                hit_tp = bh >= tp
                if hit_sl:
                    exit_idx = j
                    exit_price = sl
                    status = "LOSS"
                    r_mult = -1.0
                    break
                if hit_tp:
                    exit_idx = j
                    exit_price = tp
                    status = "WIN"
                    r_mult = tp_rr
                    break
            else:
                hit_sl = bh >= sl
                hit_tp = bl <= tp
                if hit_sl:
                    exit_idx = j
                    exit_price = sl
                    status = "LOSS"
                    r_mult = -1.0
                    break
                if hit_tp:
                    exit_idx = j
                    exit_price = tp
                    status = "WIN"
                    r_mult = tp_rr
                    break

        if status == "OPEN":
            diff = (exit_price - entry_price) if direction == "BUY" else (entry_price - exit_price)
            r_mult = round(diff / max(risk_dist, 1e-9), 2)

        pnl_usd = round(r_mult * risk_usd, 2)
        if status in ("WIN", "LOSS"):
            balance = round(balance + pnl_usd, 2)
            peak_balance = max(peak_balance, balance)
            dd = ((peak_balance - balance) / max(peak_balance, 1.0)) * 100.0
            max_dd_pct = max(max_dd_pct, dd)

        trade_id += 1
        bars_held = max(1, exit_idx - (i + 1) + 1)
        reason_parts = [f"H1 {htf_res['bias']}", f"RSI={rsi:.0f}"]
        if pat_name:
            reason_parts.append(pat_name)
        if counter_trend:
            reason_parts.append("Ngược H1")

        # Auto post-mortem for beginner learning
        if status == "WIN":
            post_mortem = (
                f"Dự báo ĐÚNG (+{r_mult:.1f}R): giá chạy thuận hướng và chạm TP sau {bars_held} nến"
                + (f" ({pat_name} hỗ trợ)." if pat_name else ".")
            )
        elif status == "LOSS":
            if counter_trend:
                post_mortem = "Dự báo SAI (-1R): kèo đi ngược xu hướng chính H1 nên bị quét SL."
            elif rsi > 70 or rsi < 30:
                post_mortem = f"Dự báo SAI (-1R): vào lúc RSI cực đoan ({rsi:.0f}) nên giá đảo chiều quét SL."
            else:
                post_mortem = f"Dự báo SAI (-1R): thị trường đảo chiều ngắn hạn sau {bars_held} nến — SL đã giúp giới hạn lỗ đúng 1R."
        else:
            post_mortem = f"Lệnh vẫn đang chạy ở cuối giai đoạn test (tạm tính {r_mult:+.2f}R)."

        trades.append(
            {
                "id": trade_id,
                "direction": direction,
                "signal_label": signal_label,
                "score": score,
                "entry_time_vn": _fmt_vn(int(nxt.time)),
                "exit_time_vn": _fmt_vn(int(e_rows[exit_idx].time)),
                "entry_price": entry_price,
                "sl": sl,
                "tp": tp,
                "exit_price": exit_price,
                "lots": lots,
                "risk_usd": round(risk_usd, 2),
                "pnl_usd": pnl_usd,
                "r_multiple": round(r_mult, 2),
                "bars_held": bars_held,
                "status": status,
                "reason": " • ".join(reason_parts),
                "post_mortem": post_mortem,
            }
        )

        if status in ("WIN", "LOSS"):
            equity_curve.append(
                {
                    "trade_no": trade_id,
                    "time_vn": _fmt_vn(int(e_rows[exit_idx].time)),
                    "equity": balance,
                }
            )

        # Resume scanning strictly AFTER the simulated trade exits (1 position at a time)
        i = exit_idx + 1

    closed = [t for t in trades if t["status"] in ("WIN", "LOSS")]
    wins = [t for t in closed if t["status"] == "WIN"]
    losses = [t for t in closed if t["status"] == "LOSS"]
    open_trades = [t for t in trades if t["status"] == "OPEN"]

    gross_profit = sum(t["pnl_usd"] for t in wins)
    gross_loss = abs(sum(t["pnl_usd"] for t in losses))
    profit_factor = round(gross_profit / gross_loss, 2) if gross_loss > 0 else (99.0 if gross_profit > 0 else 0.0)
    win_rate = round((len(wins) / len(closed)) * 100.0, 1) if closed else 0.0
    net_pnl = round(balance - initial_balance, 2)
    net_pnl_pct = round((net_pnl / max(initial_balance, 1.0)) * 100.0, 2)
    expectancy_r = round(sum(t["r_multiple"] for t in closed) / len(closed), 2) if closed else 0.0

    buys = [t for t in closed if t["direction"] == "BUY"]
    sells = [t for t in closed if t["direction"] == "SELL"]
    buy_wins = sum(1 for t in buys if t["status"] == "WIN")
    sell_wins = sum(1 for t in sells if t["status"] == "WIN")

    return {
        "summary": {
            "total_trades": len(trades),
            "closed_trades": len(closed),
            "open_trades": len(open_trades),
            "wins": len(wins),
            "losses": len(losses),
            "win_rate": win_rate,
            "initial_balance": round(initial_balance, 2),
            "final_balance": round(balance, 2),
            "net_pnl": net_pnl,
            "net_pnl_pct": net_pnl_pct,
            "profit_factor": profit_factor,
            "max_drawdown_pct": round(max_dd_pct, 2),
            "expectancy_r": expectancy_r,
            "buy_stats": {"total": len(buys), "wins": buy_wins},
            "sell_stats": {"total": len(sells), "wins": sell_wins},
            "span_start_vn": _fmt_vn(int(e_rows[start_idx].time)) if start_idx < n else "",
            "span_end_vn": _fmt_vn(int(e_rows[-1].time)) if n else "",
        },
        "equity_curve": equity_curve,
        "trades": list(reversed(trades)),
    }


def run_backtest(
    entry_df: pd.DataFrame,
    trend_df: pd.DataFrame,
    tick: Dict[str, Any],
    entry_tf: str = "M15",
    trend_tf: str = "H1",
    initial_balance: float = 1000.0,
    risk_pct: float = 1.0,
    min_score: int = 30,
    tp_rr: float = 1.5,
    cfg: AnalysisConfig = DEFAULT_CONFIG,
) -> Dict[str, Any]:
    """
    Run strictly causal bar-by-bar historical simulation + automatic beginner diagnosis.
    Also compares normal signals (>=30) vs strong-only signals (>=55).
    """
    if entry_df is None or len(entry_df) < 100:
        raise ValueError("Cần tối thiểu 100 nến lịch sử để chạy kiểm chứng (backtest).")
    if trend_df is None or len(trend_df) < 60:
        raise ValueError("Cần tối thiểu 60 nến khung xu hướng để chạy kiểm chứng.")

    edf = compute_indicators(entry_df, cfg)
    tdf = compute_indicators(trend_df, cfg)

    main_res = _simulate_core(
        edf=edf,
        tdf=tdf,
        tick=tick,
        entry_tf=entry_tf,
        trend_tf=trend_tf,
        initial_balance=initial_balance,
        risk_pct=risk_pct,
        min_score=min_score,
        tp_rr=tp_rr,
        cfg=cfg,
    )

    # Compare strong-only (>=55) filter automatically so beginners see whether stricter filtering helps
    alt_threshold = 55 if min_score < 55 else 30
    alt_res = _simulate_core(
        edf=edf,
        tdf=tdf,
        tick=tick,
        entry_tf=entry_tf,
        trend_tf=trend_tf,
        initial_balance=initial_balance,
        risk_pct=risk_pct,
        min_score=alt_threshold,
        tp_rr=tp_rr,
        cfg=cfg,
    )

    s = main_res["summary"]
    alt_s = alt_res["summary"]
    breakeven_wr = round((1.0 / (1.0 + tp_rr)) * 100.0, 1)

    if s["closed_trades"] == 0:
        grade = "CHƯA ĐỦ MẪU"
        grade_tone = "neutral"
        insights = [
            f"Trong khoảng thời gian kiểm chứng ({s['span_start_vn']} → {s['span_end_vn']}), chưa có lệnh nào đủ điều kiện chạm TP/SL với ngưỡng điểm ≥ {min_score}.",
            "Bạn có thể hạ ngưỡng tín hiệu xuống ≥ 30 hoặc đổi sang khung M15 để có nhiều điểm vào hơn.",
        ]
    else:
        if s["net_pnl"] > 0 and s["profit_factor"] >= 1.25:
            grade = "HIỆU QUẢ KHẢ QUAN"
            grade_tone = "bullish"
        elif s["net_pnl"] >= 0:
            grade = "HÒA VỐN / LÃI NHẸ"
            grade_tone = "neutral"
        else:
            grade = "CẦN LỌC TÍN HIỆU CHẶT HƠN"
            grade_tone = "bearish"

        insights = [
            (
                f"Với tỷ lệ chốt lời R:R 1:{tp_rr}, bạn chỉ cần đoán ĐÚNG trên {breakeven_wr}% số lệnh là đã hòa vốn. "
                f"Kết quả kiểm chứng trên {tick['symbol']} ({entry_tf}+{trend_tf}): Đúng {s['wins']}/{s['closed_trades']} lệnh "
                f"(Win Rate {s['win_rate']}%), Lời/Lỗ ròng {s['net_pnl']:+.2f}$ ({s['net_pnl_pct']:+.2f}%), Profit Factor = {s['profit_factor']}."
            ),
            (
                f"Phân tích theo chiều: Lệnh MUA đúng {s['buy_stats']['wins']}/{s['buy_stats']['total']} • "
                f"Lệnh BÁN đúng {s['sell_stats']['wins']}/{s['sell_stats']['total']}."
            ),
            (
                f"So sánh bộ lọc: Nếu dùng ngưỡng ≥ {alt_threshold} điểm, sẽ có {alt_s['closed_trades']} lệnh đã đóng "
                f"(Win Rate {alt_s['win_rate']}%, Lời/Lỗ {alt_s['net_pnl']:+.2f}$)."
            ),
            (
                f"Rủi ro sụt giảm tối đa (Max Drawdown): {s['max_drawdown_pct']}% nhờ luôn tuân thủ cắt lỗ SL cố định {risk_pct}% vốn/lệnh."
            ),
            (
                "Lưu ý trung thực cho người mới: Kết quả quá khứ giúp kiểm tra logic chiến lược hoạt động thế nào trên mã này, "
                "không đảm bảo 100% tương lai sẽ giống hệt — hãy thử nghiệm song song với Sổ Lệnh Giả Lập Live."
            ),
        ]

    return {
        "symbol": tick["symbol"],
        "digits": int(tick.get("digits", 2)),
        "entry_tf": entry_tf,
        "trend_tf": trend_tf,
        "params": {
            "initial_balance": initial_balance,
            "risk_pct": risk_pct,
            "min_score": min_score,
            "tp_rr": tp_rr,
            "breakeven_win_rate": breakeven_wr,
        },
        "summary": s,
        "comparison": {
            "alt_min_score": alt_threshold,
            "closed_trades": alt_s["closed_trades"],
            "win_rate": alt_s["win_rate"],
            "net_pnl": alt_s["net_pnl"],
            "profit_factor": alt_s["profit_factor"],
        },
        "auto_analysis": {
            "grade": grade,
            "tone": grade_tone,
            "insights": insights,
        },
        "equity_curve": main_res["equity_curve"],
        "trades": main_res["trades"],
    }
