from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List

DEFAULT_SYMBOL_QUERY = "XAUUSD"
GOLD_SYMBOL_CANDIDATES: List[str] = [
    "XAUUSDm",
    "XAUUSD",
    "XAUUSDc",
    "XAUUSDz",
    "XAUUSD.r",
    "GOLDm",
    "GOLD",
]

TIMEFRAME_MINUTES: Dict[str, int] = {
    "M1": 1,
    "M5": 5,
    "M15": 15,
    "M30": 30,
    "H1": 60,
    "H4": 240,
    "D1": 1440,
}

COMMON_MT5_PATHS: List[str] = [
    r"C:\Program Files\MetaTrader 5 EXNESS\terminal64.exe",
    r"C:\Program Files\Exness MetaTrader 5\terminal64.exe",
    r"C:\Program Files\MetaTrader 5\terminal64.exe",
    r"C:\Program Files (x86)\MetaTrader 5 EXNESS\terminal64.exe",
    r"C:\Program Files (x86)\MetaTrader 5\terminal64.exe",
]


@dataclass(frozen=True)
class AnalysisConfig:
    entry_tf: str = "M15"
    trend_tf: str = "H1"
    macro_tf: str = "H4"
    bars_count: int = 1000
    chart_bars: int = 800
    ema_fast: int = 20
    ema_mid: int = 50
    ema_slow: int = 200
    rsi_period: int = 14
    macd_fast: int = 12
    macd_slow: int = 26
    macd_signal: int = 9
    atr_period: int = 14
    sr_lookback: int = 300
    sr_pivot_window: int = 5
    sl_atr_mult: float = 1.5
    tp1_rr: float = 1.5
    tp2_rr: float = 2.5
    strong_threshold: int = 55
    signal_threshold: int = 30
    default_risk_pct: float = 1.0
    default_balance: float = 1000.0
    supported_entry_tfs: List[str] = field(
        default_factory=lambda: ["M5", "M15", "M30", "H1", "H4", "D1"]
    )
    supported_trend_tfs: List[str] = field(
        default_factory=lambda: ["M15", "H1", "H4", "D1"]
    )


DEFAULT_CONFIG = AnalysisConfig()
