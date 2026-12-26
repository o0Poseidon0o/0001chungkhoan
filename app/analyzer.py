from __future__ import annotations

import datetime as dt
import math
from typing import Any, Dict, List, Optional

import pandas as pd

from app.config import AnalysisConfig, DEFAULT_CONFIG
from app.indicators import (
    compute_chart_annotations,
    compute_indicators,
    detect_candle_patterns,
    detect_support_resistance,
)


def get_trading_session(utc_now: Optional[dt.datetime] = None) -> Dict[str, Any]:
    """Classify the active Forex/Gold trading session based on UTC time."""
    now = utc_now or dt.datetime.now(dt.timezone.utc)
    hour = now.hour
    vn_time = now + dt.timedelta(hours=7)
    vn_str = vn_time.strftime("%H:%M")

    if 12 <= hour < 16:
        return {
            "code": "OVERLAP",
            "name": "Giao phiên Âu – Mỹ (Giờ Vàng)",
            "volatility": "high",
            "note": "Thanh khoản & biên độ XAUUSD tốt nhất trong ngày.",
            "vn_time": vn_str,
        }
    if 7 <= hour < 12:
        return {
            "code": "LONDON",
            "name": "Phiên Âu (London)",
            "volatility": "medium_high",
            "note": "Dòng tiền châu Âu vào mạnh, dễ xuất hiện breakout xu hướng.",
            "vn_time": vn_str,
        }
    if 16 <= hour < 21:
        return {
            "code": "NEWYORK",
            "name": "Phiên Mỹ (New York)",
            "volatility": "medium",
            "note": "Chú ý tin kinh tế Mỹ và nhịp chốt lời cuối ngày.",
            "vn_time": vn_str,
        }
    if 0 <= hour < 7:
        return {
            "code": "ASIAN",
            "name": "Phiên Á (Tokyo/Sydney)",
            "volatility": "low",
            "note": "Vàng thường tích lũy biên độ hẹp, hạn chế đuổi giá.",
            "vn_time": vn_str,
        }
    return {
        "code": "ROLLOVER",
        "name": "Giờ chuyển ngày (Rollover)",
        "volatility": "caution",
        "note": "Thanh khoản mỏng, spread Exness có thể giãn mạnh — hạn chế mở lệnh mới.",
        "vn_time": vn_str,
    }


def _analyze_higher_timeframe(
    htf_df: pd.DataFrame, tf_label: str, digits: int = 2
) -> Dict[str, Any]:
    """Evaluate H1/HTF trend confirmation (range: -35 to +35)."""
    row = htf_df.iloc[-2]  # Last closed candle for stable bias
    live = htf_df.iloc[-1]
    prev = htf_df.iloc[-3]

    close = float(live["close"])
    ema20 = float(row["ema20"])
    ema50 = float(row["ema50"])
    ema200 = float(row["ema200"])
    rsi = float(row["rsi"])
    macd = float(row["macd"])
    macd_sig = float(row["macd_signal"])
    macd_hist = float(row["macd_hist"])
    prev_hist = float(prev["macd_hist"])

    score = 0
    reasons: List[Dict[str, str]] = []

    # 1. EMA alignment (max +-20)
    if close > ema20 > ema50 > ema200:
        score += 20
        reasons.append(
            {
                "type": "bullish",
                "text": f"{tf_label}: Cấu trúc EMA tăng chuẩn (Giá > EMA20 > EMA50 > EMA200)",
            }
        )
    elif close < ema20 < ema50 < ema200:
        score -= 20
        reasons.append(
            {
                "type": "bearish",
                "text": f"{tf_label}: Cấu trúc EMA giảm chuẩn (Giá < EMA20 < EMA50 < EMA200)",
            }
        )
    elif close > ema50 and ema20 > ema50:
        score += 13
        reasons.append(
            {
                "type": "bullish",
                "text": f"{tf_label}: Xu hướng ngắn-trung hạn tăng (Giá & EMA20 nằm trên EMA50)",
            }
        )
    elif close < ema50 and ema20 < ema50:
        score -= 13
        reasons.append(
            {
                "type": "bearish",
                "text": f"{tf_label}: Xu hướng ngắn-trung hạn giảm (Giá & EMA20 nằm dưới EMA50)",
            }
        )
    elif close > ema200:
        score += 5
        reasons.append(
            {
                "type": "neutral",
                "text": f"{tf_label}: Giá trên EMA200 nhưng EMA20/50 đang đan xen (tích lũy)",
            }
        )
    elif close < ema200:
        score -= 5
        reasons.append(
            {
                "type": "neutral",
                "text": f"{tf_label}: Giá dưới EMA200 nhưng EMA20/50 đang đan xen (tích lũy)",
            }
        )

    # 2. MACD HTF (max +-8)
    if macd > macd_sig and macd_hist >= prev_hist:
        score += 8
    elif macd > macd_sig:
        score += 4
    elif macd < macd_sig and macd_hist <= prev_hist:
        score -= 8
    elif macd < macd_sig:
        score -= 4

    # 3. RSI HTF regime (max +-7)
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
        bias_label = "TĂNG"
    elif score <= -12:
        bias = "BEARISH"
        bias_label = "GIẢM"
    else:
        bias = "SIDEWAYS"
        bias_label = "ĐI NGANG"

    macd_digits = max(3, digits)
    return {
        "timeframe": tf_label,
        "bias": bias,
        "bias_label": bias_label,
        "score": score,
        "max_score": 35,
        "ema20": round(ema20, digits),
        "ema50": round(ema50, digits),
        "ema200": round(ema200, digits),
        "rsi": round(rsi, 2),
        "macd": round(macd, macd_digits),
        "macd_signal": round(macd_sig, macd_digits),
        "macd_hist": round(macd_hist, macd_digits),
        "atr": round(float(row["atr"]), digits),
        "reasons": reasons,
    }


def calculate_lot_size(
    balance: float,
    risk_pct: float,
    risk_price_distance: float,
    tick_value: float = 1.0,
    tick_size: float = 0.01,
    volume_min: float = 0.01,
    volume_max: float = 200.0,
    volume_step: float = 0.01,
) -> Dict[str, Any]:
    """Calculate recommended position size (lots) for a given risk budget."""
    risk_usd = max(0.0, balance * (risk_pct / 100.0))
    if risk_price_distance <= 0 or tick_size <= 0 or tick_value <= 0:
        return {"lots": 0.0, "risk_usd": round(risk_usd, 2), "actual_risk_usd": 0.0}

    ticks = risk_price_distance / tick_size
    loss_per_lot = ticks * tick_value
    if loss_per_lot <= 0:
        return {"lots": 0.0, "risk_usd": round(risk_usd, 2), "actual_risk_usd": 0.0}

    raw_lots = risk_usd / loss_per_lot
    stepped = math.floor(raw_lots / volume_step) * volume_step
    lots = round(min(max(stepped, 0.0), volume_max), 2)
    too_small = raw_lots < volume_min
    if too_small:
        lots = volume_min
    actual_risk = round(lots * loss_per_lot, 2)

    return {
        "lots": lots,
        "risk_usd": round(risk_usd, 2),
        "actual_risk_usd": actual_risk,
        "below_min_lot": too_small,
        "loss_per_lot": round(loss_per_lot, 2),
    }


def _build_trade_plan(
    verdict: str,
    bid: float,
    ask: float,
    atr: float,
    ema20: float,
    sr: Dict[str, List[Dict[str, Any]]],
    digits: int,
    tick_meta: Dict[str, Any],
    balance: float,
    risk_pct: float,
    cfg: AnalysisConfig,
) -> Dict[str, Any]:
    """Compute ATR + structure-aware Entry, Stop Loss, TP1, TP2, and Lot size for any asset scale."""
    supports = sr.get("supports", [])
    resistances = sr.get("resistances", [])
    nearest_sup = supports[0]["price"] if supports else None
    nearest_res = resistances[0]["price"] if resistances else None

    mid = (bid + ask) / 2.0
    point = float(tick_meta.get("point", 10 ** (-digits)))
    # Asset-proportional floor so FX (1.05), Crypto (0.30), Stocks (150), and Gold (3600) all scale accurately
    min_floor = max(point * 10.0, mid * 0.0004)
    min_sl_dist = max(atr * 1.1, min_floor)
    base_sl_dist = max(atr * cfg.sl_atr_mult, min_floor * 1.35)
    max_sl_dist = max(atr * 2.4, min_floor * 2.5)

    if verdict in ("STRONG_BUY", "BUY"):
        entry = round(ask, digits)
        sl = round(entry - base_sl_dist, digits)
        if nearest_sup is not None:
            struct_sl = round(nearest_sup - atr * 0.35, digits)
            dist = entry - struct_sl
            if min_sl_dist <= dist <= max_sl_dist:
                sl = struct_sl
        risk_dist = max(round(entry - sl, digits), point * 5.0)
        tp1 = round(entry + risk_dist * cfg.tp1_rr, digits)
        tp2 = round(entry + risk_dist * cfg.tp2_rr, digits)

        pullback_zone = [
            round(min(entry, ema20) - atr * 0.25, digits),
            round(min(entry, ema20) + atr * 0.15, digits),
        ]
        note = "Kịch bản MUA tham khảo theo xu hướng — ưu tiên chờ hồi nhẹ gần EMA20 nếu giá vừa bật mạnh."
        if nearest_res is not None and nearest_res < tp1:
            note = (
                f"Lưu ý: Có vùng kháng cự gần tại {nearest_res:.{digits}f} trước TP1; "
                "cân nhắc chốt lời một phần hoặc dời SL về hòa vốn khi chạm kháng cự."
            )

        sizing = calculate_lot_size(
            balance=balance,
            risk_pct=risk_pct,
            risk_price_distance=risk_dist,
            tick_value=float(tick_meta.get("tick_value", 1.0)),
            tick_size=float(tick_meta.get("tick_size", point)),
            volume_min=float(tick_meta.get("volume_min", 0.01)),
            volume_max=float(tick_meta.get("volume_max", 200.0)),
            volume_step=float(tick_meta.get("volume_step", 0.01)),
        )
        return {
            "active": True,
            "direction": "BUY",
            "entry": entry,
            "pullback_zone": pullback_zone,
            "sl": sl,
            "tp1": tp1,
            "tp2": tp2,
            "risk_distance": round(risk_dist, digits),
            "rr1": cfg.tp1_rr,
            "rr2": cfg.tp2_rr,
            "sizing": sizing,
            "note": note,
        }

    if verdict in ("STRONG_SELL", "SELL"):
        entry = round(bid, digits)
        sl = round(entry + base_sl_dist, digits)
        if nearest_res is not None:
            struct_sl = round(nearest_res + atr * 0.35, digits)
            dist = struct_sl - entry
            if min_sl_dist <= dist <= max_sl_dist:
                sl = struct_sl
        risk_dist = max(round(sl - entry, digits), point * 5.0)
        tp1 = round(entry - risk_dist * cfg.tp1_rr, digits)
        tp2 = round(entry - risk_dist * cfg.tp2_rr, digits)

        pullback_zone = [
            round(max(entry, ema20) - atr * 0.15, digits),
            round(max(entry, ema20) + atr * 0.25, digits),
        ]
        note = "Kịch bản BÁN tham khảo theo xu hướng — ưu tiên chờ hồi nhẹ lên EMA20 nếu giá vừa rơi sâu."
        if nearest_sup is not None and nearest_sup > tp1:
            note = (
                f"Lưu ý: Có vùng hỗ trợ gần tại {nearest_sup:.{digits}f} trước TP1; "
                "cân nhắc chốt lời một phần hoặc dời SL về hòa vốn khi chạm hỗ trợ."
            )

        sizing = calculate_lot_size(
            balance=balance,
            risk_pct=risk_pct,
            risk_price_distance=risk_dist,
            tick_value=float(tick_meta.get("tick_value", 1.0)),
            tick_size=float(tick_meta.get("tick_size", point)),
            volume_min=float(tick_meta.get("volume_min", 0.01)),
            volume_max=float(tick_meta.get("volume_max", 200.0)),
            volume_step=float(tick_meta.get("volume_step", 0.01)),
        )
        return {
            "active": True,
            "direction": "SELL",
            "entry": entry,
            "pullback_zone": pullback_zone,
            "sl": sl,
            "tp1": tp1,
            "tp2": tp2,
            "risk_distance": round(risk_dist, digits),
            "rr1": cfg.tp1_rr,
            "rr2": cfg.tp2_rr,
            "sizing": sizing,
            "note": note,
        }

    sizing = calculate_lot_size(
        balance=balance,
        risk_pct=risk_pct,
        risk_price_distance=base_sl_dist,
        tick_value=float(tick_meta.get("tick_value", 1.0)),
        tick_size=float(tick_meta.get("tick_size", point)),
        volume_min=float(tick_meta.get("volume_min", 0.01)),
        volume_max=float(tick_meta.get("volume_max", 200.0)),
        volume_step=float(tick_meta.get("volume_step", 0.01)),
    )
    watch_buy = round(nearest_sup, digits) if nearest_sup is not None else round(bid - atr, digits)
    watch_sell = round(nearest_res, digits) if nearest_res is not None else round(ask + atr, digits)
    return {
        "active": False,
        "direction": "WAIT",
        "entry": None,
        "sl": None,
        "tp1": None,
        "tp2": None,
        "risk_distance": round(base_sl_dist, digits),
        "rr1": cfg.tp1_rr,
        "rr2": cfg.tp2_rr,
        "watch_buy": watch_buy,
        "watch_sell": watch_sell,
        "sizing": sizing,
        "note": (
            f"Tín hiệu chưa đồng thuận rõ ràng — ưu tiên đứng ngoài. "
            f"Theo dõi phản ứng mua quanh hỗ trợ {watch_buy:.{digits}f} hoặc bán quanh kháng cự {watch_sell:.{digits}f}."
        ),
    }


def _build_beginner_summary(
    symbol: str,
    entry_tf: str,
    trend_tf: str,
    verdict: str,
    score: int,
    htf: Dict[str, Any],
    rsi: float,
    ema20: float,
    dist_ema20_atr: float,
    sr: Dict[str, List[Dict[str, Any]]],
    plan: Dict[str, Any],
    digits: int,
    mtf_aligned: bool,
    counter_trend: bool,
) -> Dict[str, Any]:
    """Generate plain, jargon-free Vietnamese guidance tailored for beginners."""
    supports = sr.get("supports", [])
    resistances = sr.get("resistances", [])
    sup_str = f"{supports[0]['price']:.{digits}f}" if supports else "chưa rõ"
    res_str = f"{resistances[0]['price']:.{digits}f}" if resistances else "chưa rõ"

    if verdict == "STRONG_BUY":
        headline = f"Tín hiệu MUA khá rõ trên {symbol} (+{score} điểm) — xu hướng lớn và ngắn hạn đang cùng đi lên."
    elif verdict == "BUY":
        headline = f"Nghiêng về hướng MUA trên {symbol} (+{score} điểm) — có thể canh nhịp chỉnh nhẹ để vào cho an toàn."
    elif verdict == "STRONG_SELL":
        headline = f"Tín hiệu BÁN khá rõ trên {symbol} ({score} điểm) — xu hướng lớn và ngắn hạn đang cùng đi xuống."
    elif verdict == "SELL":
        headline = f"Nghiêng về hướng BÁN trên {symbol} ({score} điểm) — nên chờ giá hồi nhẹ lên gần đường vàng (EMA20) rồi mới bán."
    else:
        headline = f"Chưa có điểm vào đẹp trên {symbol} ({score:+d} điểm) — người mới nên ĐỨNG NGOÀI giữ tiền, chờ thêm."

    # 1. Big trend
    if htf["bias"] == "BULLISH":
        trend_line = f"Xu hướng chính ({trend_tf}): Đang TĂNG — tức là phe mua vẫn đang kiểm soát bức tranh lớn, ưu tiên tìm lệnh Mua thuận xu hướng."
    elif htf["bias"] == "BEARISH":
        trend_line = f"Xu hướng chính ({trend_tf}): Đang GIẢM — phe bán đang chiếm ưu thế ở khung lớn, ưu tiên tìm lệnh Bán thuận xu hướng."
    else:
        trend_line = f"Xu hướng chính ({trend_tf}): Đang ĐI NGANG — phe mua và phe bán giằng co ngang sức, rất dễ bị quét cắt lỗ nếu vào vội."

    # 2. RSI & EMA position
    if rsi > 70:
        mom_line = f"Độ nóng lực mua/bán (RSI = {rsi:.0f}): Đang QUÁ MUA (>70) — giá đã tăng nóng, không nên bấm Mua đuổi ngay đỉnh."
    elif rsi < 30:
        mom_line = f"Độ nóng lực mua/bán (RSI = {rsi:.0f}): Đang QUÁ BÁN (<30) — giá đã giảm sâu, dễ có nhịp bật hồi, tránh Bán đuổi sát đáy."
    elif rsi >= 52:
        mom_line = f"Độ nóng lực mua/bán (RSI = {rsi:.0f}): Lực mua đang khỏe và còn dư địa tăng (vùng đẹp là 52–68)."
    elif rsi <= 48:
        mom_line = f"Độ nóng lực mua/bán (RSI = {rsi:.0f}): Lực bán đang chiếm ưu thế và chưa quá lạnh (vùng đẹp là 32–48)."
    else:
        mom_line = f"Độ nóng lực mua/bán (RSI = {rsi:.0f}): Đang ở mức cân bằng 50/50 — chưa có bên nào bứt phá."

    if abs(dist_ema20_atr) > 2.2:
        mom_line += f" Giá đang cách khá xa đường trung bình vàng EMA20 ({ema20:.{digits}f}), nên kiên nhẫn chờ giá hút về gần hơn."

    # 3. Support / Resistance context
    sr_line = (
        f"Sàn & Trần gần nhất: Vùng Hỗ trợ (sàn đỡ giá) ở {sup_str} • Vùng Kháng cự (trần cản giá) ở {res_str}. "
        "Nguyên tắc đơn giản: Mua gần sàn, Bán gần trần — tránh mua ngay sát trần!"
    )

    # 4. Concrete action advice
    if plan["active"]:
        dir_vn = "MUA (Buy)" if plan["direction"] == "BUY" else "BÁN (Sell)"
        caution = " (Lưu ý: tín hiệu đang hơi ngược xu hướng khung lớn — người mới nên giảm khối lượng hoặc bỏ qua.)" if counter_trend else ""
        action_line = (
            f"Nếu bạn quyết định vào lệnh {dir_vn} trên Exness Web: tham khảo vùng vào {plan['entry']:.{digits}f}, "
            f"luôn đặt sẵn Cắt lỗ (SL) ở {plan['sl']:.{digits}f} và Chốt lời TP1 ở {plan['tp1']:.{digits}f} — chỉ nên mạo hiểm 1% vốn mỗi lệnh.{caution}"
        )
    else:
        action_line = (
            f"Cách xử lý tốt nhất lúc này: Chưa bấm lệnh. Bạn cứ bật nút 'Âm báo' lên, khi nào giá tiến về vùng sàn {sup_str} "
            f"hoặc vượt rõ qua trần {res_str} và điểm vượt mốc ±30, công cụ sẽ tự kêu chuông báo cho bạn."
        )

    return {
        "headline": headline,
        "steps": [trend_line, mom_line, sr_line, action_line],
        "aligned": mtf_aligned,
    }


def analyze_market(
    entry_df: pd.DataFrame,
    trend_df: pd.DataFrame,
    tick: Dict[str, Any],
    entry_tf: str = "M15",
    trend_tf: str = "H1",
    balance: float = 1000.0,
    risk_pct: float = 1.0,
    cfg: AnalysisConfig = DEFAULT_CONFIG,
    utc_now: Optional[dt.datetime] = None,
) -> Dict[str, Any]:
    """
    Full Multi-Timeframe Confluence Analyzer (Entry TF + Trend TF Confirmation).
    Combines EMA(20/50/200), RSI(14), MACD(12,26,9), Support/Resistance, Candle Patterns, and ATR SL/TP.
    """
    if entry_df is None or len(entry_df) < 60:
        raise ValueError("Không đủ dữ liệu nến khung vào lệnh để phân tích (cần tối thiểu 60 nến).")
    if trend_df is None or len(trend_df) < 60:
        raise ValueError("Không đủ dữ liệu nến khung xu hướng để phân tích (cần tối thiểu 60 nến).")

    edf = compute_indicators(entry_df, cfg)
    tdf = compute_indicators(trend_df, cfg)

    digits = int(tick.get("digits", 2))
    point = float(tick.get("point", 10 ** (-digits)))
    bid = float(tick["bid"])
    ask = float(tick["ask"])
    mid = (bid + ask) / 2.0

    # Higher timeframe analysis
    htf = _analyze_higher_timeframe(tdf, trend_tf, digits=digits)

    # Entry timeframe metrics (last closed candle -2 for non-repainting signals)
    closed = edf.iloc[-2]
    prev = edf.iloc[-3]
    live = edf.iloc[-1]

    ema20 = float(closed["ema20"])
    ema50 = float(closed["ema50"])
    ema200 = float(closed["ema200"])
    rsi = float(closed["rsi"])
    prev_rsi = float(prev["rsi"])
    macd = float(closed["macd"])
    macd_sig = float(closed["macd_signal"])
    macd_hist = float(closed["macd_hist"])
    prev_hist = float(prev["macd_hist"])
    atr = max(float(closed["atr"]), point * 5.0, 1e-6)

    sr = detect_support_resistance(
        edf,
        current_price=mid,
        atr=atr,
        lookback=cfg.sr_lookback,
        pivot_window=cfg.sr_pivot_window,
        digits=digits,
    )
    patterns = detect_candle_patterns(edf)
    session = get_trading_session(utc_now)

    reasons: List[Dict[str, str]] = list(htf["reasons"])

    # --- Component 2: Entry TF Trend & Structure (max +-25) ---
    m15_trend_score = 0
    if mid > ema20 > ema50 > ema200:
        m15_trend_score += 18
        reasons.append(
            {"type": "bullish", "text": f"{entry_tf}: Giá và cụm EMA20/50/200 xếp tầng tăng đẹp"}
        )
    elif mid < ema20 < ema50 < ema200:
        m15_trend_score -= 18
        reasons.append(
            {"type": "bearish", "text": f"{entry_tf}: Giá và cụm EMA20/50/200 xếp tầng giảm rõ"}
        )
    elif mid > ema50 and ema20 > ema50:
        m15_trend_score += 12
        reasons.append(
            {"type": "bullish", "text": f"{entry_tf}: Giá trên EMA50, EMA20 cắt lên EMA50"}
        )
    elif mid < ema50 and ema20 < ema50:
        m15_trend_score -= 12
        reasons.append(
            {"type": "bearish", "text": f"{entry_tf}: Giá dưới EMA50, EMA20 cắt xuống EMA50"}
        )
    else:
        reasons.append(
            {"type": "neutral", "text": f"{entry_tf}: Cụm EMA chưa đồng nhất, giá đang giằng co"}
        )

    dist_ema20_atr = (mid - ema20) / atr
    if m15_trend_score > 0:
        if -0.4 <= dist_ema20_atr <= 0.9:
            m15_trend_score += 7
            reasons.append(
                {
                    "type": "bullish",
                    "text": f"{entry_tf}: Giá nằm gần vùng cân bằng EMA20 ({ema20:.{digits}f}) — điểm vào đẹp",
                }
            )
        elif dist_ema20_atr > 2.3:
            m15_trend_score -= 7
            reasons.append(
                {
                    "type": "warning",
                    "text": f"{entry_tf}: Giá đã chạy quá xa EMA20 (+{dist_ema20_atr:.1f} ATR) — rủi ro FOMO, nên chờ hồi",
                }
            )
    elif m15_trend_score < 0:
        if -0.9 <= dist_ema20_atr <= 0.4:
            m15_trend_score -= 7
            reasons.append(
                {
                    "type": "bearish",
                    "text": f"{entry_tf}: Giá hồi sát EMA20 ({ema20:.{digits}f}) trong xu hướng giảm — điểm bán tốt",
                }
            )
        elif dist_ema20_atr < -2.3:
            m15_trend_score += 7
            reasons.append(
                {
                    "type": "warning",
                    "text": f"{entry_tf}: Giá đã rơi quá xa EMA20 ({dist_ema20_atr:.1f} ATR) — tránh bán đuổi đáy",
                }
            )
    m15_trend_score = max(-25, min(25, m15_trend_score))

    # --- Component 3: Entry TF Momentum (RSI + MACD, max +-20) ---
    momentum_score = 0
    if 52 <= rsi <= 68:
        momentum_score += 8
        reasons.append(
            {"type": "bullish", "text": f"{entry_tf}: RSI(14) = {rsi:.1f} — động lượng tăng khỏe, chưa quá mua"}
        )
    elif rsi > 74:
        momentum_score -= 6
        reasons.append(
            {"type": "warning", "text": f"{entry_tf}: RSI(14) = {rsi:.1f} — vùng quá mua (>74), cẩn trọng điều chỉnh"}
        )
    elif rsi < 30 and rsi > prev_rsi:
        momentum_score += 6
        reasons.append(
            {"type": "bullish", "text": f"{entry_tf}: RSI(14) = {rsi:.1f} — quá bán và đang vòng lên"}
        )
    elif 32 <= rsi <= 48:
        momentum_score -= 8
        reasons.append(
            {"type": "bearish", "text": f"{entry_tf}: RSI(14) = {rsi:.1f} — động lượng giảm rõ, chưa quá bán"}
        )
    elif rsi < 26:
        momentum_score += 6
        reasons.append(
            {"type": "warning", "text": f"{entry_tf}: RSI(14) = {rsi:.1f} — vùng quá bán sâu (<26), dễ bật hồi kỹ thuật"}
        )
    elif rsi > 70 and rsi < prev_rsi:
        momentum_score -= 6
        reasons.append(
            {"type": "bearish", "text": f"{entry_tf}: RSI(14) = {rsi:.1f} — suy yếu từ vùng quá mua"}
        )

    bull_cross = macd > macd_sig and float(prev["macd"]) <= float(prev["macd_signal"])
    bear_cross = macd < macd_sig and float(prev["macd"]) >= float(prev["macd_signal"])
    if bull_cross:
        momentum_score += 12
        reasons.append({"type": "bullish", "text": f"{entry_tf}: MACD vừa cắt lên đường Signal (tín hiệu tăng mới)"})
    elif bear_cross:
        momentum_score -= 12
        reasons.append({"type": "bearish", "text": f"{entry_tf}: MACD vừa cắt xuống đường Signal (tín hiệu giảm mới)"})
    elif macd > macd_sig and macd_hist > prev_hist:
        momentum_score += 9
        reasons.append({"type": "bullish", "text": f"{entry_tf}: MACD > Signal và Histogram đang mở rộng dương"})
    elif macd < macd_sig and macd_hist < prev_hist:
        momentum_score -= 9
        reasons.append({"type": "bearish", "text": f"{entry_tf}: MACD < Signal và Histogram đang mở rộng âm"})
    elif macd > macd_sig:
        momentum_score += 4
    elif macd < macd_sig:
        momentum_score -= 4
    momentum_score = max(-20, min(20, momentum_score))

    # --- Component 4: Support / Resistance & Candle Price Action (max +-20) ---
    sr_pa_score = 0
    supports = sr["supports"]
    resistances = sr["resistances"]

    if supports and supports[0]["distance_atr"] <= 1.0:
        sr_pa_score += 8
        reasons.append(
            {
                "type": "bullish",
                "text": f"Giá đang áp sát vùng Hỗ trợ mạnh {supports[0]['price']:.{digits}f} ({supports[0]['touches']} lần chạm)",
            }
        )
    if resistances and resistances[0]["distance_atr"] <= 1.0:
        sr_pa_score -= 8
        reasons.append(
            {
                "type": "bearish",
                "text": f"Giá đang áp sát vùng Kháng cự mạnh {resistances[0]['price']:.{digits}f} ({resistances[0]['touches']} lần chạm)",
            }
        )

    for pat in patterns:
        sr_pa_score += int(pat["score"])
        reasons.append({"type": pat["bias"], "text": f"{entry_tf}: Xuất hiện {pat['label']}"})

    sr_pa_score = max(-20, min(20, sr_pa_score))

    # --- Combine & Apply Multi-Timeframe Confluence Filter ---
    m15_dir_score = m15_trend_score + momentum_score
    m15_total = m15_dir_score + sr_pa_score
    raw_score = htf["score"] + m15_total

    mtf_aligned = (
        (htf["bias"] == "BULLISH" and m15_dir_score > 0 and m15_total > 0)
        or (htf["bias"] == "BEARISH" and m15_dir_score < 0 and m15_total < 0)
    )
    counter_trend = (
        (htf["bias"] == "BULLISH" and (m15_total <= -10 or m15_dir_score <= -12))
        or (htf["bias"] == "BEARISH" and (m15_total >= 10 or m15_dir_score >= 12))
    )

    if counter_trend:
        raw_score = int(round(raw_score * 0.55))
        reasons.append(
            {
                "type": "warning",
                "text": f"Cảnh báo ngược pha: {entry_tf} đi ngược xu hướng chính {trend_tf} ({htf['bias_label']}) — giảm độ tin cậy tín hiệu.",
            }
        )

    if session["code"] == "ROLLOVER":
        raw_score = int(round(raw_score * 0.6))
        reasons.append(
            {
                "type": "warning",
                "text": "Đang trong giờ Rollover (spread có thể giãn mạnh) — cân nhắc chờ phiên Á/Âu mở ổn định.",
            }
        )

    score = max(-100, min(100, int(raw_score)))

    if score >= cfg.strong_threshold:
        verdict = "STRONG_BUY"
        verdict_label = "MUA MẠNH"
    elif score >= cfg.signal_threshold:
        verdict = "BUY"
        verdict_label = "ƯU TIÊN MUA"
    elif score <= -cfg.strong_threshold:
        verdict = "STRONG_SELL"
        verdict_label = "BÁN MẠNH"
    elif score <= -cfg.signal_threshold:
        verdict = "SELL"
        verdict_label = "ƯU TIÊN BÁN"
    else:
        verdict = "NEUTRAL"
        verdict_label = "CHỜ XÁC NHẬN"

    trade_plan = _build_trade_plan(
        verdict=verdict,
        bid=bid,
        ask=ask,
        atr=atr,
        ema20=ema20,
        sr=sr,
        digits=digits,
        tick_meta=tick,
        balance=balance,
        risk_pct=risk_pct,
        cfg=cfg,
    )

    beginner_summary = _build_beginner_summary(
        symbol=tick["symbol"],
        entry_tf=entry_tf,
        trend_tf=trend_tf,
        verdict=verdict,
        score=score,
        htf=htf,
        rsi=rsi,
        ema20=ema20,
        dist_ema20_atr=dist_ema20_atr,
        sr=sr,
        plan=trade_plan,
        digits=digits,
        mtf_aligned=mtf_aligned,
        counter_trend=counter_trend,
    )

    # Serialize up to cfg.chart_bars (800 bars -> ~10-14 days on M15, months on H1/H4)
    chart_df = edf.tail(cfg.chart_bars)
    annotations = compute_chart_annotations(chart_df, digits=digits)
    first_ts = int(chart_df["time"].iloc[0])
    last_ts = int(chart_df["time"].iloc[-1])
    span_hours = max(1.0, (last_ts - first_ts) / 3600.0)
    span_days = round(span_hours / 24.0, 1)
    first_vn = (dt.datetime.fromtimestamp(first_ts, dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%d/%m %H:%M")
    last_vn = (dt.datetime.fromtimestamp(last_ts, dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%d/%m %H:%M")
    span_text = (
        f"{len(chart_df)} nến • ~{span_days} ngày ({first_vn} → {last_vn})"
        if span_days >= 1.5
        else f"{len(chart_df)} nến • ~{int(round(span_hours))} giờ ({first_vn} → {last_vn})"
    )

    candles = []
    ema20_series = []
    ema50_series = []
    ema200_series = []
    rsi_series = []
    macd_hist_series = []
    macd_digits = max(3, digits)

    for row in chart_df.itertuples(index=False):
        t = int(row.time)
        candles.append(
            {
                "time": t,
                "open": round(float(row.open), digits),
                "high": round(float(row.high), digits),
                "low": round(float(row.low), digits),
                "close": round(float(row.close), digits),
            }
        )
        ema20_series.append({"time": t, "value": round(float(row.ema20), digits)})
        ema50_series.append({"time": t, "value": round(float(row.ema50), digits)})
        ema200_series.append({"time": t, "value": round(float(row.ema200), digits)})
        rsi_series.append({"time": t, "value": round(float(row.rsi), 2)})
        hist_val = round(float(row.macd_hist), macd_digits)
        macd_hist_series.append(
            {
                "time": t,
                "value": hist_val,
                "color": "#10b981" if hist_val >= 0 else "#f43f5e",
            }
        )

    return {
        "symbol": tick["symbol"],
        "entry_tf": entry_tf,
        "trend_tf": trend_tf,
        "last_closed_bar_time": int(closed["time"]),
        "live_bar_time": int(live["time"]),
        "tick": tick,
        "session": session,
        "verdict": verdict,
        "verdict_label": verdict_label,
        "score": score,
        "mtf_aligned": mtf_aligned,
        "counter_trend": counter_trend,
        "beginner_summary": beginner_summary,
        "breakdown": {
            "htf_trend": {"score": htf["score"], "max": 35, "label": f"Xu hướng {trend_tf}"},
            "m15_structure": {"score": m15_trend_score, "max": 25, "label": f"Cấu trúc EMA {entry_tf}"},
            "m15_momentum": {"score": momentum_score, "max": 20, "label": f"Động lượng RSI/MACD {entry_tf}"},
            "sr_price_action": {"score": sr_pa_score, "max": 20, "label": "Hỗ trợ/Kháng cự & Nến"},
        },
        "htf": htf,
        "indicators": {
            "ema20": round(ema20, digits),
            "ema50": round(ema50, digits),
            "ema200": round(ema200, digits),
            "rsi": round(rsi, 2),
            "macd": round(macd, macd_digits),
            "macd_signal": round(macd_sig, macd_digits),
            "macd_hist": round(macd_hist, macd_digits),
            "atr": round(atr, digits),
            "dist_ema20_atr": round(dist_ema20_atr, 2),
        },
        "support_resistance": sr,
        "patterns": patterns,
        "reasons": reasons,
        "trade_plan": trade_plan,
        "chart_meta": {
            "bars_count": len(chart_df),
            "span_hours": round(span_hours, 1),
            "span_days": span_days,
            "first_time_vn": first_vn,
            "last_time_vn": last_vn,
            "span_text": span_text,
        },
        "chart": {
            "candles": candles,
            "ema20": ema20_series,
            "ema50": ema50_series,
            "ema200": ema200_series,
            "rsi": rsi_series,
            "macd_hist": macd_hist_series,
            "trendlines": annotations["trendlines"],
            "markers": annotations["markers"],
            "ema_explain": annotations["ema_explain"],
        },
    }
