from __future__ import annotations

import math
import time
from typing import Dict

import numpy as np
import pandas as pd

from app.config import TIMEFRAME_MINUTES


def generate_demo_candles(
    tf: str = "M15",
    count: int = 300,
    scenario: str = "uptrend",
    base_price: float = 2660.0,
) -> pd.DataFrame:
    """
    Generate realistic synthetic XAUUSD candles strictly for UI preview
    when MT5 is not connected yet.
    """
    minutes = TIMEFRAME_MINUTES.get(tf, 15)
    step_sec = minutes * 60
    now = int(time.time())
    aligned_now = now - (now % step_sec)

    seed_map = {"uptrend": 42, "downtrend": 84, "range": 126}
    rng = np.random.default_rng(seed_map.get(scenario, 42))

    vol_scale = math.sqrt(minutes / 15.0) * 1.9
    times = np.array([aligned_now - (count - 1 - i) * step_sec for i in range(count)], dtype=np.int64)

    x = np.linspace(0.0, 1.0, count)
    if scenario == "uptrend":
        # Clean bullish trend (EMA20 > EMA50 > EMA200), pullback around x=0.90, then resumption up
        wave = 7.5 * np.sin(2.0 * math.pi * 4.0 * x - 0.8) + 3.0 * np.sin(2.0 * math.pi * 11.0 * x)
        drift = 78.0 * x
        pullback = -7.0 * np.exp(-((x - 0.91) / 0.032) ** 2)
        resume = 4.5 * np.clip((x - 0.94) / 0.06, 0.0, 1.0)
        trend_curve = base_price + drift + wave + pullback + resume
    elif scenario == "downtrend":
        # Clean bearish mirror (EMA20 < EMA50 < EMA200), relief bounce around x=0.91, then drop
        wave = -7.5 * np.sin(2.0 * math.pi * 4.0 * x - 0.8) - 3.0 * np.sin(2.0 * math.pi * 11.0 * x)
        drift = -78.0 * x
        bounce = 7.0 * np.exp(-((x - 0.91) / 0.032) ** 2)
        resume = -4.5 * np.clip((x - 0.94) / 0.06, 0.0, 1.0)
        trend_curve = base_price + 85.0 + drift + wave + bounce + resume
    else:
        # Sideways range with clear support/resistance bounds
        wave = 14.0 * np.sin(2.0 * math.pi * 5.0 * x) + 5.0 * np.cos(2.0 * math.pi * 12.0 * x)
        trend_curve = base_price + 30.0 + wave

    raw_noise = rng.normal(0, vol_scale * 0.25, size=count)
    # Keep final 15 bars smooth so scenario verdict is reliable for UI testing
    raw_noise[-15:] *= 0.25
    noise = np.cumsum(raw_noise)
    noise = noise - np.linspace(noise[0], noise[-1], count)
    closes = trend_curve + noise

    # Subtle live micro-tick animation on the last forming candle
    live_wiggle = math.sin(time.time() * 0.9) * (vol_scale * 0.14)
    closes[-1] += live_wiggle

    opens = np.empty(count, dtype=float)
    opens[0] = closes[0] - rng.normal(0, vol_scale * 0.35)
    opens[1:] = closes[:-1]

    wick_up = np.abs(rng.normal(0, vol_scale * 0.45, size=count))
    wick_dn = np.abs(rng.normal(0, vol_scale * 0.45, size=count))
    highs = np.maximum(opens, closes) + wick_up
    lows = np.minimum(opens, closes) - wick_dn
    volumes = rng.integers(350, 2600, size=count)

    df = pd.DataFrame(
        {
            "time": times,
            "open": np.round(opens, 2),
            "high": np.round(highs, 2),
            "low": np.round(lows, 2),
            "close": np.round(closes, 2),
            "tick_volume": volumes,
        }
    )
    return df


def generate_demo_tick(last_close: float) -> Dict[str, float | int | str]:
    spread_price = 0.22  # ~22 points typical Exness Standard XAUUSDm spread
    bid = round(float(last_close), 2)
    ask = round(bid + spread_price, 2)
    return {
        "symbol": "XAUUSDm (DEMO)",
        "bid": bid,
        "ask": ask,
        "spread_points": 22,
        "spread_price": round(spread_price, 2),
        "digits": 2,
        "point": 0.01,
        "time": int(time.time()),
        "contract_size": 100.0,
        "tick_value": 1.0,
        "tick_size": 0.01,
        "volume_min": 0.01,
        "volume_max": 200.0,
        "volume_step": 0.01,
    }
