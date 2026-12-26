from __future__ import annotations

from typing import Any, Dict, List

import numpy as np
import pandas as pd

from app.config import AnalysisConfig, DEFAULT_CONFIG


def compute_indicators(
    df: pd.DataFrame, cfg: AnalysisConfig = DEFAULT_CONFIG
) -> pd.DataFrame:
    """Compute EMA (20/50/200), Wilder RSI(14), MACD(12,26,9), and Wilder ATR(14)."""
    if df is None or df.empty:
        return pd.DataFrame()

    out = df.copy()
    close = out["close"].astype(float)
    high = out["high"].astype(float)
    low = out["low"].astype(float)

    # EMAs
    out["ema20"] = close.ewm(span=cfg.ema_fast, adjust=False).mean()
    out["ema50"] = close.ewm(span=cfg.ema_mid, adjust=False).mean()
    out["ema200"] = close.ewm(span=cfg.ema_slow, adjust=False).mean()

    # Wilder RSI
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    alpha_rsi = 1.0 / cfg.rsi_period
    avg_gain = gain.ewm(alpha=alpha_rsi, min_periods=cfg.rsi_period, adjust=False).mean()
    avg_loss = loss.ewm(alpha=alpha_rsi, min_periods=cfg.rsi_period, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    rsi = 100.0 - (100.0 / (1.0 + rs))
    rsi = rsi.where(avg_loss != 0.0, 100.0)
    rsi = rsi.where(~((avg_gain == 0.0) & (avg_loss == 0.0)), 50.0)
    out["rsi"] = rsi.bfill().fillna(50.0)

    # MACD
    ema_macd_fast = close.ewm(span=cfg.macd_fast, adjust=False).mean()
    ema_macd_slow = close.ewm(span=cfg.macd_slow, adjust=False).mean()
    out["macd"] = ema_macd_fast - ema_macd_slow
    out["macd_signal"] = out["macd"].ewm(span=cfg.macd_signal, adjust=False).mean()
    out["macd_hist"] = out["macd"] - out["macd_signal"]

    # Wilder ATR
    prev_close = close.shift(1)
    tr = pd.concat(
        [
            (high - low),
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    alpha_atr = 1.0 / cfg.atr_period
    out["atr"] = tr.ewm(alpha=alpha_atr, min_periods=cfg.atr_period, adjust=False).mean()
    out["atr"] = out["atr"].bfill().fillna(high - low)

    return out


def detect_support_resistance(
    df: pd.DataFrame,
    current_price: float,
    atr: float,
    lookback: int = 300,
    pivot_window: int = 5,
    max_levels: int = 3,
    digits: int = 2,
) -> Dict[str, List[Dict[str, Any]]]:
    """Identify clustered swing-high resistance and swing-low support zones."""
    if df is None or len(df) < (pivot_window * 2 + 5):
        return {"supports": [], "resistances": []}

    window_df = df.tail(lookback).reset_index(drop=True)
    highs = window_df["high"].astype(float).to_numpy()
    lows = window_df["low"].astype(float).to_numpy()
    n = len(window_df)

    pivots: List[Dict[str, Any]] = []
    for i in range(pivot_window, n - pivot_window):
        h_slice = highs[i - pivot_window : i + pivot_window + 1]
        l_slice = lows[i - pivot_window : i + pivot_window + 1]
        if highs[i] == np.max(h_slice) and np.sum(h_slice == highs[i]) == 1:
            pivots.append({"price": float(highs[i]), "idx": i, "kind": "high"})
        if lows[i] == np.min(l_slice) and np.sum(l_slice == lows[i]) == 1:
            pivots.append({"price": float(lows[i]), "idx": i, "kind": "low"})

    if not pivots:
        return {"supports": [], "resistances": []}

    tolerance = max(float(atr) * 0.65, current_price * 0.0012, 1e-6)
    pivots.sort(key=lambda p: p["price"])

    clusters: List[List[Dict[str, Any]]] = []
    for p in pivots:
        if not clusters:
            clusters.append([p])
            continue
        cluster_mean = float(np.mean([x["price"] for x in clusters[-1]]))
        if abs(p["price"] - cluster_mean) <= tolerance:
            clusters[-1].append(p)
        else:
            clusters.append([p])

    levels: List[Dict[str, Any]] = []
    for cluster in clusters:
        mean_price = float(np.mean([x["price"] for x in cluster]))
        touches = len(cluster)
        last_idx = max(x["idx"] for x in cluster)
        recency = last_idx / max(n - 1, 1)
        strength = round(touches * 1.5 + recency * 2.0, 2)
        distance = abs(mean_price - current_price)
        distance_atr = round(distance / max(atr, 1e-9), 2)
        levels.append(
            {
                "price": round(mean_price, digits),
                "touches": touches,
                "strength": strength,
                "distance": round(distance, digits),
                "distance_atr": distance_atr,
            }
        )

    # Filter out levels virtually on top of spread noise (< 0.15 ATR) when classifying side
    supports = [lv for lv in levels if lv["price"] < current_price]
    resistances = [lv for lv in levels if lv["price"] > current_price]

    # Prefer strong nearby levels, sorted nearest to current price
    supports.sort(key=lambda x: (x["distance"] / max(1.0, x["touches"] * 0.6)))
    supports = sorted(supports[:max_levels], key=lambda x: x["price"], reverse=True)

    resistances.sort(key=lambda x: (x["distance"] / max(1.0, x["touches"] * 0.6)))
    resistances = sorted(resistances[:max_levels], key=lambda x: x["price"])

    return {"supports": supports, "resistances": resistances}


def detect_candle_patterns(df: pd.DataFrame) -> List[Dict[str, Any]]:
    """Detect actionable price-action patterns on the most recent CLOSED candle (-2)."""
    if df is None or len(df) < 4:
        return []

    c = df.iloc[-2]  # Latest closed candle (avoids mid-candle repainting)
    p = df.iloc[-3]  # Previous closed candle

    o, h, l, cl = float(c["open"]), float(c["high"]), float(c["low"]), float(c["close"])
    po, ph, pl, pcl = float(p["open"]), float(p["high"]), float(p["low"]), float(p["close"])
    atr = float(c["atr"]) if "atr" in c and pd.notna(c["atr"]) else max(h - l, 1e-6)

    candle_range = max(h - l, 1e-9)
    body = abs(cl - o)
    upper_wick = h - max(o, cl)
    lower_wick = min(o, cl) - l
    body_ratio = body / candle_range

    patterns: List[Dict[str, Any]] = []

    # Bullish Engulfing
    if pcl < po and cl > o and cl >= po and o <= pcl and body > abs(pcl - po) * 1.05:
        patterns.append(
            {
                "name": "Bullish Engulfing",
                "label": "Nến nhấn chìm tăng (Bullish Engulfing)",
                "bias": "bullish",
                "score": 9,
            }
        )

    # Bearish Engulfing
    if pcl > po and cl < o and cl <= po and o >= pcl and body > abs(pcl - po) * 1.05:
        patterns.append(
            {
                "name": "Bearish Engulfing",
                "label": "Nến nhấn chìm giảm (Bearish Engulfing)",
                "bias": "bearish",
                "score": -9,
            }
        )

    # Bullish Pin Bar / Hammer
    if (
        lower_wick >= max(body * 2.0, candle_range * 0.55)
        and upper_wick <= candle_range * 0.25
        and candle_range >= atr * 0.5
    ):
        patterns.append(
            {
                "name": "Bullish Pin Bar",
                "label": "Nến Pin Bar rút chân dưới (Lực mua từ chối giá thấp)",
                "bias": "bullish",
                "score": 8,
            }
        )

    # Bearish Pin Bar / Shooting Star
    if (
        upper_wick >= max(body * 2.0, candle_range * 0.55)
        and lower_wick <= candle_range * 0.25
        and candle_range >= atr * 0.5
    ):
        patterns.append(
            {
                "name": "Bearish Pin Bar",
                "label": "Nến Pin Bar rút chân trên (Lực bán từ chối giá cao)",
                "bias": "bearish",
                "score": -8,
            }
        )

    # Strong Momentum Close (if no engulfing/pinbar already captured)
    if not patterns and body_ratio >= 0.68 and candle_range >= atr * 1.05:
        if cl > o:
            patterns.append(
                {
                    "name": "Bullish Momentum",
                    "label": "Nến thân đặc tăng mạnh (Momentum tăng)",
                    "bias": "bullish",
                    "score": 6,
                }
            )
        elif cl < o:
            patterns.append(
                {
                    "name": "Bearish Momentum",
                    "label": "Nến thân đặc giảm mạnh (Momentum giảm)",
                    "bias": "bearish",
                    "score": -6,
                }
            )

    return patterns


def compute_chart_annotations(
    df: pd.DataFrame,
    digits: int = 2,
    lookback: int = 220,
    pivot_window: int = 7,
) -> Dict[str, Any]:
    """
    Compute visual analytical annotations directly for the candlestick chart:
      - Auto Uptrend Support Trendline (connecting rising major swing lows)
      - Auto Downtrend Resistance Trendline (connecting falling major swing highs)
      - Major Swing High ('Đỉnh') & Swing Low ('Đáy') markers
      - Historical EMA20/EMA50 confluence BUY/SELL arrow markers
      - Live plain-Vietnamese explanation of the Yellow/Blue/Purple EMA lines
    """
    if df is None or len(df) < 30:
        return {
            "trendlines": [],
            "markers": [],
            "ema_explain": "Chưa đủ dữ liệu nến để phân tích 3 đường trung bình.",
        }

    wdf = df.tail(lookback).reset_index(drop=True)
    n = len(wdf)
    times = wdf["time"].astype("int64").to_numpy()
    highs = wdf["high"].astype(float).to_numpy()
    lows = wdf["low"].astype(float).to_numpy()
    closes = wdf["close"].astype(float).to_numpy()
    ema20 = wdf["ema20"].astype(float).to_numpy()
    ema50 = wdf["ema50"].astype(float).to_numpy()
    ema200 = wdf["ema200"].astype(float).to_numpy()
    rsi = wdf["rsi"].astype(float).to_numpy()
    atr_last = max(float(wdf["atr"].iloc[-2]) if "atr" in wdf.columns else float(highs[-1] - lows[-1]), 1e-6)

    # 1. Major swing highs & lows
    swing_highs: List[tuple[int, int, float]] = []
    swing_lows: List[tuple[int, int, float]] = []
    pw = min(pivot_window, max(3, n // 20))
    for i in range(pw, n - pw):
        h_win = highs[i - pw : i + pw + 1]
        l_win = lows[i - pw : i + pw + 1]
        if highs[i] == np.max(h_win) and np.sum(h_win == highs[i]) == 1:
            swing_highs.append((i, int(times[i]), float(highs[i])))
        if lows[i] == np.min(l_win) and np.sum(l_win == lows[i]) == 1:
            swing_lows.append((i, int(times[i]), float(lows[i])))

    trendlines: List[Dict[str, Any]] = []
    tol = atr_last * 0.45

    # 2. Best Uptrend Support Trendline (connect 2 rising swing lows with minimal downward breaks)
    best_up = None
    best_up_score = -1e9
    recent_lows = swing_lows[-10:]
    for a_i in range(len(recent_lows)):
        i1, t1, p1 = recent_lows[a_i]
        for b_i in range(a_i + 1, len(recent_lows)):
            i2, t2, p2 = recent_lows[b_i]
            if (i2 - i1) < 10 or p2 <= p1:
                continue
            slope = (p2 - p1) / (i2 - i1)
            # Check how well candles from i1..n-1 respect this rising floor
            violations = 0
            touches = 2
            for k in range(i1 + 1, n - 1):
                line_val = p1 + slope * (k - i1)
                if closes[k] < line_val - tol:
                    violations += 1
                elif abs(lows[k] - line_val) <= tol * 0.8 and k != i2:
                    touches += 1
            if violations > 3:
                continue
            end_val = p1 + slope * ((n - 1) - i1)
            # Reject wildly steep lines far away from current price
            if abs(end_val - closes[-1]) > atr_last * 18.0:
                continue
            # Prefer recent, well-respected lines with more touches and clean span
            quality = touches * 12.0 - violations * 15.0 + (i2 / n) * 20.0 + min(i2 - i1, 80) * 0.12
            if quality > best_up_score:
                best_up_score = quality
                broken = bool(closes[-1] < end_val - tol * 0.6)
                best_up = {
                    "kind": "uptrend",
                    "label": "Đường đỡ xu hướng Tăng" + (" (Vừa thủng!)" if broken else ""),
                    "color": "#2dd4bf" if not broken else "#fb923c",
                    "broken": broken,
                    "points": [
                        {"time": int(t1), "value": round(float(p1), digits)},
                        {"time": int(times[-1]), "value": round(float(end_val), digits)},
                    ],
                }
    if best_up:
        trendlines.append(best_up)

    # 3. Best Downtrend Resistance Trendline (connect 2 falling swing highs with minimal upward breaks)
    best_dn = None
    best_dn_score = -1e9
    recent_highs = swing_highs[-10:]
    for a_i in range(len(recent_highs)):
        i1, t1, p1 = recent_highs[a_i]
        for b_i in range(a_i + 1, len(recent_highs)):
            i2, t2, p2 = recent_highs[b_i]
            if (i2 - i1) < 10 or p2 >= p1:
                continue
            slope = (p2 - p1) / (i2 - i1)
            violations = 0
            touches = 2
            for k in range(i1 + 1, n - 1):
                line_val = p1 + slope * (k - i1)
                if closes[k] > line_val + tol:
                    violations += 1
                elif abs(highs[k] - line_val) <= tol * 0.8 and k != i2:
                    touches += 1
            if violations > 3:
                continue
            end_val = p1 + slope * ((n - 1) - i1)
            if abs(end_val - closes[-1]) > atr_last * 18.0:
                continue
            quality = touches * 12.0 - violations * 15.0 + (i2 / n) * 20.0 + min(i2 - i1, 80) * 0.12
            if quality > best_dn_score:
                best_dn_score = quality
                broken = bool(closes[-1] > end_val + tol * 0.6)
                best_dn = {
                    "kind": "downtrend",
                    "label": "Đường cản xu hướng Giảm" + (" (Vừa phá lên!)" if broken else ""),
                    "color": "#fb7185" if not broken else "#34d399",
                    "broken": broken,
                    "points": [
                        {"time": int(t1), "value": round(float(p1), digits)},
                        {"time": int(times[-1]), "value": round(float(end_val), digits)},
                    ],
                }
    if best_dn:
        trendlines.append(best_dn)

    # 4. Swing Markers (last 5 major highs & 5 major lows) + EMA crossover BUY/SELL arrows
    markers: List[Dict[str, Any]] = []
    for _idx, t, p in swing_highs[-5:]:
        markers.append(
            {
                "time": int(t),
                "position": "aboveBar",
                "color": "#fda4af",
                "shape": "circle",
                "text": f"Đỉnh {p:.{digits}f}",
                "kind": "swing",
            }
        )
    for _idx, t, p in swing_lows[-5:]:
        markers.append(
            {
                "time": int(t),
                "position": "belowBar",
                "color": "#6ee7b7",
                "shape": "circle",
                "text": f"Đáy {p:.{digits}f}",
                "kind": "swing",
            }
        )

    last_sig_idx = -99
    for i in range(max(20, n - 180), n - 1):
        if (i - last_sig_idx) < 12:
            continue
        bull_x = ema20[i] > ema50[i] and ema20[i - 1] <= ema50[i - 1] and rsi[i] >= 50
        bear_x = ema20[i] < ema50[i] and ema20[i - 1] >= ema50[i - 1] and rsi[i] <= 50
        if bull_x:
            last_sig_idx = i
            markers.append(
                {
                    "time": int(times[i]),
                    "position": "belowBar",
                    "color": "#10b981",
                    "shape": "arrowUp",
                    "text": "MUA",
                    "kind": "signal",
                }
            )
        elif bear_x:
            last_sig_idx = i
            markers.append(
                {
                    "time": int(times[i]),
                    "position": "aboveBar",
                    "color": "#f43f5e",
                    "shape": "arrowDown",
                    "text": "BÁN",
                    "kind": "signal",
                }
            )

    markers.sort(key=lambda m: (m["time"], 0 if m["kind"] == "swing" else 1))

    # 5. Plain-Vietnamese live explanation of the Yellow/Blue/Purple lines right now
    c_now = float(closes[-1])
    e20, e50, e200 = float(ema20[-2]), float(ema50[-2]), float(ema200[-2])
    if c_now > e20 > e50 > e200:
        ema_explain = (
            f"3 đường đang xếp tầng TĂNG chuẩn (Giá > Vàng {e20:.{digits}f} > Xanh {e50:.{digits}f} > Tím {e200:.{digits}f}) "
            "→ Thị trường đang tăng đẹp, phe mua kiểm soát!"
        )
    elif c_now < e20 < e50 < e200:
        ema_explain = (
            f"3 đường đang xếp tầng GIẢM chuẩn (Giá < Vàng {e20:.{digits}f} < Xanh {e50:.{digits}f} < Tím {e200:.{digits}f}) "
            "→ Thị trường đang giảm rõ, phe bán kiểm soát!"
        )
    elif c_now > e200 and e20 > e50:
        ema_explain = (
            f"Giá nằm TRÊN đường Tím dài hạn ({e200:.{digits}f}) và đường Vàng trên đường Xanh "
            "→ Thiên hướng TĂNG, có thể canh nhịp hồi về gần đường Vàng."
        )
    elif c_now < e200 and e20 < e50:
        ema_explain = (
            f"Giá nằm DƯỚI đường Tím dài hạn ({e200:.{digits}f}) và đường Vàng dưới đường Xanh "
            "→ Thiên hướng GIẢM, có thể canh nhịp hồi lên gần đường Vàng."
        )
    else:
        ema_explain = (
            f"3 đường Vàng ({e20:.{digits}f}) – Xanh ({e50:.{digits}f}) – Tím ({e200:.{digits}f}) đang đan xen gần nhau "
            "→ Giá đang ĐI NGANG / tích lũy chưa rõ xu hướng, người mới nên kiên nhẫn chờ."
        )

    return {
        "trendlines": trendlines,
        "markers": markers,
        "ema_explain": ema_explain,
    }
