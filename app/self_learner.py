from __future__ import annotations

import datetime as dt
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd

from app.analyzer import get_trading_session
from app.backtester import (
    _causal_candle_score,
    _fmt_vn,
    _nearest_causal_sr,
    _precompute_confirmed_pivots,
    _score_htf_row,
)
from app.config import AnalysisConfig, DEFAULT_CONFIG, TIMEFRAME_MINUTES
from app.indicators import compute_indicators


def _extract_causal_bars(
    edf: pd.DataFrame,
    tdf: pd.DataFrame,
    tick: Dict[str, Any],
    trend_tf: str,
    cfg: AnalysisConfig,
) -> List[Dict[str, Any]]:
    """Precompute strictly causal signal features for every candle once (zero look-ahead)."""
    digits = int(tick.get("digits", 2))
    point = float(tick.get("point", 10 ** (-digits)))

    e_rows = list(edf.itertuples(index=False))
    t_rows = list(tdf.itertuples(index=False))
    t_times = np.array([int(r.time) for r in t_rows], dtype=np.int64)
    htf_step_sec = TIMEFRAME_MINUTES.get(trend_tf, 60) * 60

    highs = edf["high"].astype(float).to_numpy()
    lows = edf["low"].astype(float).to_numpy()
    swing_highs, swing_lows = _precompute_confirmed_pivots(highs, lows, w=cfg.sr_pivot_window)

    n = len(e_rows)
    bars: List[Dict[str, Any]] = []

    for i in range(n):
        c = e_rows[i]
        bar_ts = int(c.time)
        entry: Dict[str, Any] = {
            "idx": i,
            "time": bar_ts,
            "open": float(c.open),
            "high": float(c.high),
            "low": float(c.low),
            "close": float(c.close),
            "valid": False,
            "score": 0,
            "htf_bias": "SIDEWAYS",
            "mtf_aligned": False,
            "counter_trend": False,
            "rsi": 50.0,
            "atr": point * 10.0,
        }
        if i < 60 or i >= n - 2:
            bars.append(entry)
            continue

        htf_idx = int(np.searchsorted(t_times + htf_step_sec, bar_ts, side="right")) - 1
        if htf_idx < 3:
            bars.append(entry)
            continue

        prev = e_rows[i - 1]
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

        sr_pa = 0
        nearest_sup, nearest_res = _nearest_causal_sr(i, mid, atr, swing_highs, swing_lows)
        if nearest_sup is not None and (mid - nearest_sup) / atr <= 1.0:
            sr_pa += 8
        if nearest_res is not None and (nearest_res - mid) / atr <= 1.0:
            sr_pa -= 8
        pat_score, _pat_name = _causal_candle_score(c, prev, atr)
        sr_pa = max(-20, min(20, sr_pa + pat_score))

        m15_dir = m15_trend + mom
        m15_total = m15_dir + sr_pa
        raw_score = htf_res["score"] + m15_total

        mtf_aligned = (
            (htf_res["bias"] == "BULLISH" and m15_dir > 0 and m15_total > 0)
            or (htf_res["bias"] == "BEARISH" and m15_dir < 0 and m15_total < 0)
        )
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

        entry.update(
            {
                "valid": True,
                "score": max(-100, min(100, int(raw_score))),
                "htf_bias": htf_res["bias"],
                "mtf_aligned": mtf_aligned,
                "counter_trend": counter_trend,
                "rsi": rsi,
                "atr": atr,
            }
        )
        bars.append(entry)

    return bars


def _eval_strategy_slice(
    bars: List[Dict[str, Any]],
    start_idx: int,
    end_idx: int,
    digits: int,
    point: float,
    half_spread: float,
    min_score: int,
    tp_rr: float,
    direction_mode: str,
    require_mtf_aligned: bool,
    avoid_rsi_extreme: bool,
    risk_pct: float = 1.0,
    initial_balance: float = 10000.0,
    cfg: AnalysisConfig = DEFAULT_CONFIG,
    collect_trades: bool = False,
) -> Dict[str, Any]:
    """Fast causal simulation of a candidate rule set over [start_idx, end_idx)."""
    n = min(end_idx, len(bars) - 2)
    balance = float(initial_balance)
    peak = balance
    max_dd = 0.0
    wins = 0
    losses = 0
    gross_win = 0.0
    gross_loss = 0.0
    trades_out: List[Dict[str, Any]] = []

    i = start_idx
    trade_no = 0

    while i < n:
        b = bars[i]
        if not b["valid"]:
            i += 1
            continue

        score = int(b["score"])
        if abs(score) < min_score:
            i += 1
            continue

        direction = "BUY" if score > 0 else "SELL"
        if direction_mode == "BUY_ONLY" and direction != "BUY":
            i += 1
            continue
        if direction_mode == "SELL_ONLY" and direction != "SELL":
            i += 1
            continue
        if require_mtf_aligned and not b["mtf_aligned"]:
            i += 1
            continue
        if avoid_rsi_extreme:
            if direction == "BUY" and b["rsi"] > 72.0:
                i += 1
                continue
            if direction == "SELL" and b["rsi"] < 28.0:
                i += 1
                continue

        nxt = bars[i + 1]
        raw_open = float(nxt["open"])
        atr = float(b["atr"])
        min_floor = max(point * 10.0, raw_open * 0.0004)
        sl_dist = max(atr * cfg.sl_atr_mult, min_floor * 1.35)
        tp_dist = sl_dist * tp_rr

        if direction == "BUY":
            entry_price = round(raw_open + half_spread, digits)
            sl = round(max(entry_price - sl_dist, point), digits)
            tp = round(entry_price + tp_dist, digits)
        else:
            entry_price = round(raw_open - half_spread, digits)
            sl = round(entry_price + sl_dist, digits)
            tp = round(max(entry_price - tp_dist, point), digits)

        risk_usd = balance * (risk_pct / 100.0)
        exit_idx = None
        outcome = None
        exit_price = entry_price

        max_hold = min(n, i + 72)
        for j in range(i + 1, max_hold):
            bar_j = bars[j]
            if direction == "BUY":
                hit_sl = bar_j["low"] <= sl
                hit_tp = bar_j["high"] >= tp
            else:
                hit_sl = bar_j["high"] >= sl
                hit_tp = bar_j["low"] <= tp

            if hit_sl and hit_tp:
                # Conservative: assume SL hit first if both touched inside same bar
                outcome = "LOSS"
                exit_price = sl
                exit_idx = j
                break
            if hit_sl:
                outcome = "LOSS"
                exit_price = sl
                exit_idx = j
                break
            if hit_tp:
                outcome = "WIN"
                exit_price = tp
                exit_idx = j
                break

        if outcome is None:
            # Close at timeout mark to avoid open bias
            exit_idx = max_hold - 1
            exit_price = float(bars[exit_idx]["close"])
            actual_diff = (
                exit_price - entry_price if direction == "BUY" else entry_price - exit_price
            )
            pnl_r = actual_diff / max(sl_dist, 1e-9)
            pnl = risk_usd * pnl_r
            outcome = "WIN" if pnl > 0 else "LOSS"
        else:
            pnl_r = tp_rr if outcome == "WIN" else -1.0
            pnl = risk_usd * pnl_r

        balance += pnl
        if pnl > 0:
            wins += 1
            gross_win += pnl
        else:
            losses += 1
            gross_loss += abs(pnl)

        if balance > peak:
            peak = balance
        dd = ((peak - balance) / peak) * 100.0 if peak > 0 else 0.0
        if dd > max_dd:
            max_dd = dd

        trade_no += 1
        if collect_trades:
            trades_out.append(
                {
                    "id": trade_no,
                    "direction": direction,
                    "score": score,
                    "mtf_aligned": bool(b["mtf_aligned"]),
                    "rsi": round(float(b["rsi"]), 1),
                    "entry_time_vn": _fmt_vn(int(nxt["time"])),
                    "exit_time_vn": _fmt_vn(int(bars[exit_idx]["time"])),
                    "entry": entry_price,
                    "sl": sl,
                    "tp": tp,
                    "exit_price": round(exit_price, digits),
                    "outcome": outcome,
                    "pnl_r": round(pnl_r, 2),
                    "pnl": round(pnl, 2),
                }
            )

        i = (exit_idx + 1) if exit_idx is not None else (i + 2)

    closed = wins + losses
    win_rate = round((wins / closed) * 100.0, 1) if closed > 0 else 0.0
    net_pnl = round(balance - initial_balance, 2)
    net_pnl_pct = round(((balance - initial_balance) / initial_balance) * 100.0, 2)
    pf = round(gross_win / gross_loss, 2) if gross_loss > 0 else (3.0 if gross_win > 0 else 0.0)
    expectancy_r = round(((net_pnl / (initial_balance * risk_pct / 100.0)) / closed), 2) if closed > 0 else 0.0

    # Anti-overfitting fitness score: rewards statistical sample size, PF, return, penalizes DD
    sample_factor = min(1.0, closed / 8.0)
    fitness = (
        (net_pnl_pct * 1.4 + (min(pf, 3.0) - 1.0) * 12.0 - max_dd * 0.8) * sample_factor
        if closed >= 3
        else -50.0 + closed * 5.0
    )

    return {
        "trades": closed,
        "wins": wins,
        "losses": losses,
        "win_rate": win_rate,
        "net_pnl": net_pnl,
        "net_pnl_pct": net_pnl_pct,
        "profit_factor": pf,
        "max_drawdown_pct": round(max_dd, 2),
        "expectancy_r": expectancy_r,
        "fitness": round(fitness, 2),
        "trade_list": trades_out,
    }


def train_symbol_ai_model(
    entry_df: pd.DataFrame,
    trend_df: pd.DataFrame,
    tick: Dict[str, Any],
    entry_tf: str = "H4",
    trend_tf: str = "D1",
    direction_pref: str = "auto",
    cfg: AnalysisConfig = DEFAULT_CONFIG,
) -> Dict[str, Any]:
    """
    Per-Symbol Walk-Forward AI Self-Training Engine:
    - Splits THAT specific symbol's history into 70% Training + 30% Unseen Blind Testing.
    - Runs a multi-rule tournament (min_score, tp_rr, MTF alignment, direction mode, RSI guard).
    - Selects the best non-overfit rule set on 70% Train and blindly verifies it on the 30% newest data.
    """
    if entry_df is None or len(entry_df) < 110:
        raise ValueError("Cần tối thiểu 110 nến lịch sử cho mã này để AI tự học và kiểm chứng mù.")
    if trend_df is None or len(trend_df) < 60:
        raise ValueError("Chưa đủ nến khung xu hướng để huấn luyện AI cho mã này.")

    edf = compute_indicators(entry_df, cfg)
    tdf = compute_indicators(trend_df, cfg)

    digits = int(tick.get("digits", 2))
    point = float(tick.get("point", 10 ** (-digits)))
    spread_price = max(float(tick.get("spread_price", point * 10)), point * 2)
    half_spread = spread_price / 2.0

    bars = _extract_causal_bars(edf, tdf, tick, trend_tf=trend_tf, cfg=cfg)
    n = len(bars)
    start_idx = max(60, min(140, n - 80))
    usable = n - 2 - start_idx
    if usable < 40:
        raise ValueError("Khoảng lịch sử quá ngắn để chia tập Học (70%) và Kiểm chứng (30%).")

    split_idx = start_idx + int(usable * 0.70)
    symbol_name = str(tick["symbol"])
    is_vn = symbol_name.upper().endswith(".VN")

    if direction_pref == "BUY_ONLY":
        dir_modes = ["BUY_ONLY"]
    elif direction_pref == "BOTH":
        dir_modes = ["BOTH", "BUY_ONLY"]
    else:
        # VN base stocks only support Long (T+2.5), so test BUY_ONLY primarily + BOTH for study
        dir_modes = ["BUY_ONLY", "BOTH"] if is_vn else ["BOTH", "BUY_ONLY", "SELL_ONLY"]

    candidates: List[Dict[str, Any]] = []
    for d_mode in dir_modes:
        for min_sc in (30, 40, 50, 60):
            for rr in (1.5, 2.0, 2.5):
                for req_mtf in (False, True):
                    for rsi_guard in (False, True):
                        train_res = _eval_strategy_slice(
                            bars=bars,
                            start_idx=start_idx,
                            end_idx=split_idx,
                            digits=digits,
                            point=point,
                            half_spread=half_spread,
                            min_score=min_sc,
                            tp_rr=rr,
                            direction_mode=d_mode,
                            require_mtf_aligned=req_mtf,
                            avoid_rsi_extreme=rsi_guard,
                            cfg=cfg,
                        )
                        candidates.append(
                            {
                                "params": {
                                    "min_score": min_sc,
                                    "tp_rr": rr,
                                    "direction_mode": d_mode,
                                    "require_mtf_aligned": req_mtf,
                                    "avoid_rsi_extreme": rsi_guard,
                                },
                                "train": train_res,
                            }
                        )

    candidates.sort(
        key=lambda c: (
            c["train"]["fitness"],
            c["train"]["profit_factor"],
            c["train"]["net_pnl_pct"],
        ),
        reverse=True,
    )
    best = candidates[0]
    bp = best["params"]

    # Blind Out-of-Sample Test (30% newest unseen candles) for Best Learned Rule
    oos_res = _eval_strategy_slice(
        bars=bars,
        start_idx=split_idx,
        end_idx=n - 1,
        digits=digits,
        point=point,
        half_spread=half_spread,
        min_score=bp["min_score"],
        tp_rr=bp["tp_rr"],
        direction_mode=bp["direction_mode"],
        require_mtf_aligned=bp["require_mtf_aligned"],
        avoid_rsi_extreme=bp["avoid_rsi_extreme"],
        cfg=cfg,
        collect_trades=True,
    )

    # Baseline default strategy on the exact same 30% unseen test period
    baseline_dir = "BUY_ONLY" if is_vn else "BOTH"
    baseline_oos = _eval_strategy_slice(
        bars=bars,
        start_idx=split_idx,
        end_idx=n - 1,
        digits=digits,
        point=point,
        half_spread=half_spread,
        min_score=30,
        tp_rr=1.5,
        direction_mode=baseline_dir,
        require_mtf_aligned=False,
        avoid_rsi_extreme=False,
        cfg=cfg,
    )

    # Evaluate top 5 on OOS too for full transparency
    top_table = []
    for rank, cand in enumerate(candidates[:5], start=1):
        cp = cand["params"]
        c_oos = _eval_strategy_slice(
            bars=bars,
            start_idx=split_idx,
            end_idx=n - 1,
            digits=digits,
            point=point,
            half_spread=half_spread,
            min_score=cp["min_score"],
            tp_rr=cp["tp_rr"],
            direction_mode=cp["direction_mode"],
            require_mtf_aligned=cp["require_mtf_aligned"],
            avoid_rsi_extreme=cp["avoid_rsi_extreme"],
            cfg=cfg,
        )
        top_table.append(
            {
                "rank": rank,
                **cp,
                "train_trades": cand["train"]["trades"],
                "train_win_rate": cand["train"]["win_rate"],
                "train_pnl_pct": cand["train"]["net_pnl_pct"],
                "train_pf": cand["train"]["profit_factor"],
                "test_trades": c_oos["trades"],
                "test_win_rate": c_oos["win_rate"],
                "test_pnl_pct": c_oos["net_pnl_pct"],
                "test_pf": c_oos["profit_factor"],
            }
        )

    # Honest generalization verdict
    if oos_res["trades"] >= 3 and oos_res["net_pnl_pct"] > 0 and oos_res["profit_factor"] >= 1.25:
        verdict = "VERIFIED_EDGE"
        verdict_label = "ĐÃ KIỂM CHỨNG HIỆU QUẢ TRÊN DỮ LIỆU MỚI"
        recommended_risk = 1.5
    elif oos_res["trades"] >= 2 and oos_res["net_pnl_pct"] >= -1.0:
        verdict = "MODERATE"
        verdict_label = "KHẢ QUAN — NÊN KIỂM CHỨNG THÊM TIỀN ẢO"
        recommended_risk = 1.0
    else:
        verdict = "NEEDS_CAUTION"
        verdict_label = "MÃ NÀY ĐANG KHÓ ĐOÁN — THẬN TRỌNG GIẢM RỦI RO"
        recommended_risk = 0.75

    dir_vn = (
        "Chỉ đánh chiều MUA (chuẩn cổ phiếu cơ sở)"
        if bp["direction_mode"] == "BUY_ONLY"
        else "Chỉ đánh chiều BÁN (xu hướng giảm chủ đạo)"
        if bp["direction_mode"] == "SELL_ONLY"
        else "Linh hoạt cả 2 chiều MUA & BÁN"
    )

    insights = [
        (
            f"AI đã tự mô phỏng {len(candidates)} bộ quy tắc trên 70% lịch sử cũ của {symbol_name} "
            f"({ _fmt_vn(bars[start_idx]['time']) } → { _fmt_vn(bars[split_idx]['time']) }) "
            f"và chọn ra công thức tối ưu nhất: {dir_vn}, ngưỡng điểm ≥ {bp['min_score']}, chốt lời R:R 1:{bp['tp_rr']}"
            + (", bắt buộc đồng pha 2 khung" if bp["require_mtf_aligned"] else "")
            + (", né mua/bán khi RSI quá nóng/quá lạnh" if bp["avoid_rsi_extreme"] else "")
            + "."
        ),
        (
            f"Kết quả kiểm chứng mù trên 30% dữ liệu MỚI NHẤT chưa từng nhìn thấy "
            f"({ _fmt_vn(bars[split_idx]['time']) } → { _fmt_vn(bars[n - 2]['time']) }): "
            f"{oos_res['wins']}/{oos_res['trades']} lệnh thắng (Win Rate {oos_res['win_rate']}%), "
            f"Lợi nhuận {oos_res['net_pnl_pct']:+.2f}%, Profit Factor = {oos_res['profit_factor']}, Max DD = -{oos_res['max_drawdown_pct']}%."
        ),
        (
            f"So sánh với chiến lược mặc định (ngưỡng ≥30, R:R 1:1.5) trên cùng 30% dữ liệu mới: "
            f"Mặc định đạt {baseline_oos['net_pnl_pct']:+.2f}% ({baseline_oos['win_rate']}% WR, {baseline_oos['trades']} lệnh) "
            f"so với AI Tự Học đạt {oos_res['net_pnl_pct']:+.2f}% ({oos_res['win_rate']}% WR, {oos_res['trades']} lệnh)."
        ),
        (
            f"Khuyến nghị quản trị rủi ro riêng cho {symbol_name}: dùng tối đa {recommended_risk}% vốn/lệnh "
            "và kết hợp thêm lệnh giả lập thực tế trên mã này để AI tiếp tục tinh chỉnh."
        ),
    ]

    now_vn = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%H:%M %d/%m/%Y")

    return {
        "symbol": symbol_name,
        "digits": digits,
        "entry_tf": entry_tf,
        "trend_tf": trend_tf,
        "trained_at_vn": now_vn,
        "bars_used": n,
        "candidates_tested": len(candidates),
        "train_span_vn": f"{_fmt_vn(bars[start_idx]['time'])} → {_fmt_vn(bars[split_idx]['time'])}",
        "test_span_vn": f"{_fmt_vn(bars[split_idx]['time'])} → {_fmt_vn(bars[n - 2]['time'])}",
        "verdict": verdict,
        "verdict_label": verdict_label,
        "learned_rules": {
            "min_score": bp["min_score"],
            "tp_rr": bp["tp_rr"],
            "direction_mode": bp["direction_mode"],
            "require_mtf_aligned": bp["require_mtf_aligned"],
            "avoid_rsi_extreme": bp["avoid_rsi_extreme"],
            "recommended_risk_pct": recommended_risk,
        },
        "train_metrics": {k: v for k, v in best["train"].items() if k != "trade_list"},
        "test_metrics": {k: v for k, v in oos_res.items() if k != "trade_list"},
        "baseline_test_metrics": {k: v for k, v in baseline_oos.items() if k != "trade_list"},
        "insights": insights,
        "top_candidates": top_table,
        "oos_trades": oos_res["trade_list"][-20:],
    }
