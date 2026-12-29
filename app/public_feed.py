from __future__ import annotations

import datetime as dt
import threading
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx
import pandas as pd

from app.config import TIMEFRAME_MINUTES

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ExnessGoldAnalyzer/1.2"

PUBLIC_CATEGORIES: List[Dict[str, str]] = [
    {"id": "vn_stocks", "label": "Cổ phiếu VN", "icon": "🇻🇳"},
    {"id": "stocks", "label": "Cổ phiếu Mỹ", "icon": "🏢"},
    {"id": "indices", "label": "Chỉ số & USD", "icon": "📈"},
    {"id": "commodities", "label": "Vàng & Hàng hóa", "icon": "🥇"},
    {"id": "forex", "label": "Forex (Ngoại tệ)", "icon": "💱"},
    {"id": "crypto", "label": "Crypto 24/7", "icon": "₿"},
]

# 35 popular Exness-compatible instruments across 5 markets (zero login required)
PUBLIC_SYMBOL_CATALOG: List[Dict[str, Any]] = [
    # --- Commodities ---
    {
        "name": "XAUUSD",
        "short": "Vàng Spot",
        "category": "commodities",
        "description": "Vàng Spot quốc tế (Swissquote + COMEX GC=F)",
        "kind": "yahoo_spot",
        "yahoo": "GC=F",
        "swissquote": ("XAU", "USD"),
        "digits": 2,
        "point": 0.01,
        "tick_value": 1.0,
        "tick_size": 0.01,
        "contract_size": 100.0,
    },
    {
        "name": "PAXGUSDT",
        "short": "Vàng 24/7",
        "category": "commodities",
        "description": "Vàng số neo 1:1 Vàng vật chất — chạy 24/7 cả lễ & cuối tuần (Binance)",
        "kind": "binance",
        "binance": "PAXGUSDT",
        "digits": 2,
        "point": 0.01,
        "tick_value": 1.0,
        "tick_size": 0.01,
        "contract_size": 100.0,
    },
    {
        "name": "XAGUSD",
        "short": "Bạc Spot",
        "category": "commodities",
        "description": "Bạc quốc tế (Swissquote Spot + COMEX SI=F)",
        "kind": "yahoo_spot",
        "yahoo": "SI=F",
        "swissquote": ("XAG", "USD"),
        "digits": 3,
        "point": 0.001,
        "tick_value": 5.0,
        "tick_size": 0.001,
        "contract_size": 5000.0,
    },
    {
        "name": "USOIL",
        "short": "Dầu WTI",
        "category": "commodities",
        "description": "Dầu thô Mỹ WTI (CL=F)",
        "kind": "yahoo_spot",
        "yahoo": "CL=F",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 10.0,
        "tick_size": 0.01,
        "contract_size": 1000.0,
    },
    {
        "name": "UKOIL",
        "short": "Dầu Brent",
        "category": "commodities",
        "description": "Dầu thô Brent quốc tế (BZ=F)",
        "kind": "yahoo_spot",
        "yahoo": "BZ=F",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 10.0,
        "tick_size": 0.01,
        "contract_size": 1000.0,
    },
    {
        "name": "NATGAS",
        "short": "Khí tự nhiên",
        "category": "commodities",
        "description": "Khí tự nhiên Mỹ (NG=F)",
        "kind": "yahoo_spot",
        "yahoo": "NG=F",
        "swissquote": None,
        "digits": 3,
        "point": 0.001,
        "tick_value": 10.0,
        "tick_size": 0.001,
        "contract_size": 10000.0,
    },
    # --- Forex ---
    {
        "name": "EURUSD",
        "short": "EUR/USD",
        "category": "forex",
        "description": "Euro / Đô la Mỹ — cặp Forex thanh khoản cao nhất thế giới",
        "kind": "yahoo_spot",
        "yahoo": "EURUSD=X",
        "swissquote": ("EUR", "USD"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 1.0,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    {
        "name": "GBPUSD",
        "short": "GBP/USD",
        "category": "forex",
        "description": "Bảng Anh / Đô la Mỹ (biên độ mạnh phiên Âu – Mỹ)",
        "kind": "yahoo_spot",
        "yahoo": "GBPUSD=X",
        "swissquote": ("GBP", "USD"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 1.0,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    {
        "name": "USDJPY",
        "short": "USD/JPY",
        "category": "forex",
        "description": "Đô la Mỹ / Yên Nhật (nhạy lãi suất Mỹ – Nhật)",
        "kind": "yahoo_spot",
        "yahoo": "USDJPY=X",
        "swissquote": ("USD", "JPY"),
        "digits": 3,
        "point": 0.001,
        "tick_value": 0.65,
        "tick_size": 0.001,
        "contract_size": 100000.0,
    },
    {
        "name": "AUDUSD",
        "short": "AUD/USD",
        "category": "forex",
        "description": "Đô la Úc / Đô la Mỹ (tương quan hàng hóa & phiên Á)",
        "kind": "yahoo_spot",
        "yahoo": "AUDUSD=X",
        "swissquote": ("AUD", "USD"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 1.0,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    {
        "name": "USDCAD",
        "short": "USD/CAD",
        "category": "forex",
        "description": "Đô la Mỹ / Đô la Canada (nhạy theo giá Dầu)",
        "kind": "yahoo_spot",
        "yahoo": "USDCAD=X",
        "swissquote": ("USD", "CAD"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 0.72,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    {
        "name": "USDCHF",
        "short": "USD/CHF",
        "category": "forex",
        "description": "Đô la Mỹ / Franc Thụy Sĩ (tài sản trú ẩn)",
        "kind": "yahoo_spot",
        "yahoo": "USDCHF=X",
        "swissquote": ("USD", "CHF"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 1.12,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    {
        "name": "NZDUSD",
        "short": "NZD/USD",
        "category": "forex",
        "description": "Đô la New Zealand / Đô la Mỹ",
        "kind": "yahoo_spot",
        "yahoo": "NZDUSD=X",
        "swissquote": ("NZD", "USD"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 1.0,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    {
        "name": "EURJPY",
        "short": "EUR/JPY",
        "category": "forex",
        "description": "Euro / Yên Nhật (cặp chéo xu hướng rõ)",
        "kind": "yahoo_spot",
        "yahoo": "EURJPY=X",
        "swissquote": ("EUR", "JPY"),
        "digits": 3,
        "point": 0.001,
        "tick_value": 0.65,
        "tick_size": 0.001,
        "contract_size": 100000.0,
    },
    {
        "name": "GBPJPY",
        "short": "GBP/JPY",
        "category": "forex",
        "description": "Bảng Anh / Yên Nhật (biến động rất mạnh)",
        "kind": "yahoo_spot",
        "yahoo": "GBPJPY=X",
        "swissquote": ("GBP", "JPY"),
        "digits": 3,
        "point": 0.001,
        "tick_value": 0.65,
        "tick_size": 0.001,
        "contract_size": 100000.0,
    },
    {
        "name": "EURGBP",
        "short": "EUR/GBP",
        "category": "forex",
        "description": "Euro / Bảng Anh (biên độ êm, ít nhiễu)",
        "kind": "yahoo_spot",
        "yahoo": "EURGBP=X",
        "swissquote": ("EUR", "GBP"),
        "digits": 5,
        "point": 0.00001,
        "tick_value": 1.25,
        "tick_size": 0.00001,
        "contract_size": 100000.0,
    },
    # --- Crypto 24/7 ---
    {
        "name": "BTCUSD",
        "short": "Bitcoin",
        "category": "crypto",
        "description": "Bitcoin 24/7 (Binance BTCUSDT)",
        "kind": "binance",
        "binance": "BTCUSDT",
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "ETHUSD",
        "short": "Ethereum",
        "category": "crypto",
        "description": "Ethereum 24/7 (Binance ETHUSDT)",
        "kind": "binance",
        "binance": "ETHUSDT",
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "SOLUSD",
        "short": "Solana",
        "category": "crypto",
        "description": "Solana 24/7 (Binance SOLUSDT)",
        "kind": "binance",
        "binance": "SOLUSDT",
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "BNBUSD",
        "short": "BNB",
        "category": "crypto",
        "description": "BNB 24/7 (Binance BNBUSDT)",
        "kind": "binance",
        "binance": "BNBUSDT",
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "XRPUSD",
        "short": "XRP",
        "category": "crypto",
        "description": "Ripple XRP 24/7 (Binance XRPUSDT)",
        "kind": "binance",
        "binance": "XRPUSDT",
        "digits": 4,
        "point": 0.0001,
        "tick_value": 0.01,
        "tick_size": 0.0001,
        "contract_size": 100.0,
    },
    {
        "name": "DOGEUSD",
        "short": "Dogecoin",
        "category": "crypto",
        "description": "Dogecoin 24/7 (Binance DOGEUSDT)",
        "kind": "binance",
        "binance": "DOGEUSDT",
        "digits": 5,
        "point": 0.00001,
        "tick_value": 0.01,
        "tick_size": 0.00001,
        "contract_size": 1000.0,
    },
    {
        "name": "ADAUSD",
        "short": "Cardano",
        "category": "crypto",
        "description": "Cardano ADA 24/7 (Binance ADAUSDT)",
        "kind": "binance",
        "binance": "ADAUSDT",
        "digits": 4,
        "point": 0.0001,
        "tick_value": 0.01,
        "tick_size": 0.0001,
        "contract_size": 100.0,
    },
    {
        "name": "LINKUSD",
        "short": "Chainlink",
        "category": "crypto",
        "description": "Chainlink 24/7 (Binance LINKUSDT)",
        "kind": "binance",
        "binance": "LINKUSDT",
        "digits": 3,
        "point": 0.001,
        "tick_value": 0.01,
        "tick_size": 0.001,
        "contract_size": 10.0,
    },
    # --- Indices & USD ---
    {
        "name": "USTEC",
        "short": "Nasdaq 100",
        "category": "indices",
        "description": "Chỉ số công nghệ Mỹ Nasdaq 100 (NQ=F)",
        "kind": "yahoo_spot",
        "yahoo": "NQ=F",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.2,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "US500",
        "short": "S&P 500",
        "category": "indices",
        "description": "Chỉ số 500 công ty lớn nhất Mỹ S&P 500 (ES=F)",
        "kind": "yahoo_spot",
        "yahoo": "ES=F",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.5,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "US30",
        "short": "Dow Jones",
        "category": "indices",
        "description": "Chỉ số công nghiệp Dow Jones 30 (YM=F)",
        "kind": "yahoo_spot",
        "yahoo": "YM=F",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.1,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "DXY",
        "short": "Chỉ số USD",
        "category": "indices",
        "description": "US Dollar Index — thường đi ngược chiều với Vàng XAUUSD (DX-Y.NYB)",
        "kind": "yahoo_spot",
        "yahoo": "DX-Y.NYB",
        "swissquote": None,
        "digits": 3,
        "point": 0.001,
        "tick_value": 1.0,
        "tick_size": 0.001,
        "contract_size": 1000.0,
    },
    # --- US Stocks ---
    {
        "name": "NVDA",
        "short": "NVIDIA",
        "category": "stocks",
        "description": "Cổ phiếu NVIDIA Corp (AI & GPU)",
        "kind": "yahoo_spot",
        "yahoo": "NVDA",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "AAPL",
        "short": "Apple",
        "category": "stocks",
        "description": "Cổ phiếu Apple Inc.",
        "kind": "yahoo_spot",
        "yahoo": "AAPL",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "TSLA",
        "short": "Tesla",
        "category": "stocks",
        "description": "Cổ phiếu Tesla Inc. (biến động mạnh)",
        "kind": "yahoo_spot",
        "yahoo": "TSLA",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "MSFT",
        "short": "Microsoft",
        "category": "stocks",
        "description": "Cổ phiếu Microsoft Corp.",
        "kind": "yahoo_spot",
        "yahoo": "MSFT",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "AMZN",
        "short": "Amazon",
        "category": "stocks",
        "description": "Cổ phiếu Amazon.com Inc.",
        "kind": "yahoo_spot",
        "yahoo": "AMZN",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "GOOGL",
        "short": "Google",
        "category": "stocks",
        "description": "Cổ phiếu Alphabet Inc. (Google)",
        "kind": "yahoo_spot",
        "yahoo": "GOOGL",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    {
        "name": "META",
        "short": "Meta",
        "category": "stocks",
        "description": "Cổ phiếu Meta Platforms (Facebook)",
        "kind": "yahoo_spot",
        "yahoo": "META",
        "swissquote": None,
        "digits": 2,
        "point": 0.01,
        "tick_value": 0.01,
        "tick_size": 0.01,
        "contract_size": 1.0,
    },
    # --- Vietnam Stocks (VN30 / HOSE via Yahoo Finance .VN) ---
    {
        "name": "FPT.VN",
        "short": "FPT Corp",
        "category": "vn_stocks",
        "description": "CTCP FPT — Công nghệ & Viễn thông hàng đầu Việt Nam (HOSE, đơn vị VND)",
        "kind": "yahoo_spot",
        "yahoo": "FPT.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "VCB.VN",
        "short": "Vietcombank",
        "category": "vn_stocks",
        "description": "Ngân hàng TMCP Ngoại thương Việt Nam — Vốn hóa lớn nhất HOSE (VND)",
        "kind": "yahoo_spot",
        "yahoo": "VCB.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "HPG.VN",
        "short": "Hòa Phát",
        "category": "vn_stocks",
        "description": "Tập đoàn Hòa Phát — Thép & Công nghiệp nặng (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "HPG.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "VNM.VN",
        "short": "Vinamilk",
        "category": "vn_stocks",
        "description": "CTCP Sữa Việt Nam — Cổ phiếu phòng thủ & cổ tức đều (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "VNM.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "MWG.VN",
        "short": "Thế Giới Di Động",
        "category": "vn_stocks",
        "description": "Đầu tư Thế Giới Di Động — Bán lẻ công nghệ & Bách Hóa Xanh (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "MWG.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "TCB.VN",
        "short": "Techcombank",
        "category": "vn_stocks",
        "description": "Ngân hàng TMCP Kỹ Thương Việt Nam — Ngân hàng tư nhân hàng đầu (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "TCB.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "MBB.VN",
        "short": "MB Bank",
        "category": "vn_stocks",
        "description": "Ngân hàng TMCP Quân Đội — Tăng trưởng tín dụng & số hóa mạnh (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "MBB.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "SSI.VN",
        "short": "Chứng khoán SSI",
        "category": "vn_stocks",
        "description": "CTCP Chứng khoán SSI — Nhạy theo thanh khoản thị trường (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "SSI.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "VIC.VN",
        "short": "Vingroup",
        "category": "vn_stocks",
        "description": "Tập đoàn Vingroup — Bất động sản, Công nghiệp & Dịch vụ (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "VIC.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
    {
        "name": "GAS.VN",
        "short": "PV Gas",
        "category": "vn_stocks",
        "description": "Tổng Công ty Khí Việt Nam — Năng lượng & dầu khí vốn hóa lớn (HOSE, VND)",
        "kind": "yahoo_spot",
        "yahoo": "GAS.VN",
        "swissquote": None,
        "digits": 0,
        "point": 1.0,
        "tick_value": 100.0,
        "tick_size": 100.0,
        "contract_size": 1.0,
    },
]

BINANCE_INTERVAL_MAP = {
    "M1": "1m",
    "M5": "5m",
    "M15": "15m",
    "M30": "30m",
    "H1": "1h",
    "H4": "4h",
    "D1": "1d",
}

# Extended historical ranges (up to 1 month for M15, 6 months for H1/H4, 2 years for D1)
YAHOO_INTERVAL_MAP = {
    "M1": ("1m", "5d"),
    "M5": ("5m", "1mo"),
    "M15": ("15m", "1mo"),
    "M30": ("30m", "1mo"),
    "H1": ("60m", "6mo"),
    "H4": ("60m", "6mo"),  # resampled cleanly to 4h
    "D1": ("1d", "2y"),
}

# DNSE / Entrade real-time Vietnam stock chart API mapping: (resolution, lookback_days)
DNSE_INTERVAL_MAP = {
    "M1": ("1", 7),
    "M5": ("5", 30),
    "M15": ("15", 60),
    "M30": ("30", 90),
    "H1": ("1H", 180),
    "H4": ("1H", 365),  # resampled to 4h
    "D1": ("1D", 1095),
}


def resolve_public_spec(symbol: str, force_gold_247: bool = False) -> Dict[str, Any]:
    """Resolve catalog symbols (including Exness suffixes) OR custom Yahoo/Binance tickers."""
    raw = (symbol or "XAUUSD").upper().strip()
    clean = raw
    for suffix in ("M", "C", "Z", ".R"):
        if len(clean) >= 7 and clean.endswith(suffix) and not clean.endswith("USDT"):
            clean = clean[: -len(suffix)]
            break

    if force_gold_247 and (clean.startswith("XAU") or clean.startswith("GOLD") or clean == "PAXGUSDT"):
        return next(s for s in PUBLIC_SYMBOL_CATALOG if s["name"] == "PAXGUSDT")

    if clean.startswith("GOLD"):
        clean = "XAUUSD"

    for spec in PUBLIC_SYMBOL_CATALOG:
        if spec["name"] == clean or spec.get("binance") == raw or spec.get("yahoo") == raw:
            return spec

    # Dynamic custom Binance pair (e.g. SUIUSDT, AVAXUSDT, PEPEUSDT)
    if raw.endswith("USDT") and len(raw) >= 6:
        return {
            "name": raw,
            "short": raw.replace("USDT", ""),
            "category": "crypto",
            "description": f"{raw} 24/7 (Binance Live)",
            "kind": "binance",
            "binance": raw,
            "digits": 4,
            "point": 0.0001,
            "tick_value": 0.01,
            "tick_size": 0.0001,
            "contract_size": 100.0,
        }

    # Dynamic custom Yahoo ticker (e.g. AMD, NFLX, VCB.VN, FPT.VN, ^GSPC)
    if 1 <= len(raw) <= 12 and all(ch.isalnum() or ch in ".-=^" for ch in raw):
        return {
            "name": raw,
            "short": raw,
            "category": "stocks",
            "description": f"Mã tùy chọn {raw} (Yahoo Finance)",
            "kind": "yahoo_spot",
            "yahoo": raw,
            "swissquote": None,
            "digits": 2,
            "point": 0.01,
            "tick_value": 0.01,
            "tick_size": 0.01,
            "contract_size": 1.0,
        }

    return PUBLIC_SYMBOL_CATALOG[0]


def _infer_digits_from_price(price: float, default_digits: int) -> int:
    if price <= 0:
        return default_digits
    if price < 1.0:
        return max(default_digits, 4)
    if price < 20.0:
        return max(default_digits, 3)
    return default_digits


YAHOO_BASES = (
    "https://query1.finance.yahoo.com",
    "https://query2.finance.yahoo.com",
)

# Seconds per intraday bar as returned by Yahoo (H4 is built from 60m bars)
YAHOO_BAR_SECONDS = {"M1": 60, "M5": 300, "M15": 900, "M30": 1800, "H1": 3600, "H4": 3600}

# A quote older than this while the exchange is "open" means a holiday / halt
QUOTE_STALE_AFTER = 3600


def _yahoo_market_state(meta: Dict[str, Any], now_ts: int) -> str:
    """REGULAR | PRE | POST | CLOSED, from the exchange's own trading calendar."""
    periods = meta.get("currentTradingPeriod") or {}

    def _inside(name: str) -> bool:
        p = periods.get(name) or {}
        return int(p.get("start") or 0) <= now_ts < int(p.get("end") or 0)

    if _inside("regular"):
        age = now_ts - int(meta.get("regularMarketTime") or 0)
        opened = now_ts - int(periods["regular"]["start"])
        # Just after the open the last trade may still be yesterday's (delayed feeds)
        return "REGULAR" if age <= QUOTE_STALE_AFTER or opened < 1200 else "CLOSED"
    if _inside("pre"):
        return "PRE"
    if _inside("post"):
        return "POST"
    return "CLOSED"


def _vn_market_state(last_bar_ts: int, now_ts: int) -> str:
    """HOSE hours 09:00-11:30 & 13:00-15:00 (UTC+7); no bar today means a holiday."""
    tz = dt.timezone(dt.timedelta(hours=7))
    now = dt.datetime.fromtimestamp(now_ts, tz)
    minutes = now.hour * 60 + now.minute
    if now.weekday() >= 5 or not (540 <= minutes < 900):
        return "CLOSED"
    if dt.datetime.fromtimestamp(last_bar_ts, tz).date() != now.date() and minutes >= 560:
        return "CLOSED"
    return "BREAK" if 690 <= minutes < 780 else "REGULAR"


def _vn_next_open(state: str, now_ts: int) -> Optional[int]:
    """Next HOSE opening by weekday (public holidays are not known here)."""
    if state == "REGULAR":
        return None
    now = dt.datetime.fromtimestamp(now_ts, dt.timezone(dt.timedelta(hours=7)))
    if state == "BREAK":
        return int(now.replace(hour=13, minute=0, second=0, microsecond=0).timestamp())
    day = now.replace(hour=9, minute=0, second=0, microsecond=0)
    while day <= now or day.weekday() >= 5:
        day += dt.timedelta(days=1)
    return int(day.timestamp())


BINANCE_BASES = (
    "https://data-api.binance.vision",
    "https://api.binance.com",
)


def _binance_to_yahoo_symbol(binance_symbol: str) -> str:
    s = binance_symbol.upper().strip()
    if s.endswith("USDT"):
        return f"{s[:-4]}-USD"
    if s.endswith("USD"):
        return f"{s[:-3]}-USD"
    return f"{s}-USD"


class PublicMarketFeed:
    """
    Zero-login live market data client using free public endpoints:
      - Swissquote public BBO feed for live Spot XAU/USD, XAG/USD & FX Bid/Ask
      - Yahoo Finance chart API (extended 1mo–2y history) for Commodities, FX, Indices, Stocks
      - Binance public API (up to 1000 bars) for 24/7 Gold (PAXGUSDT) & Crypto
    """

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._cache: Dict[str, Tuple[float, Any]] = {}
        self._tls = threading.local()

    @property
    def _http(self) -> httpx.Client:
        client = getattr(self._tls, "http", None)
        if client is None:
            client = httpx.Client(
                timeout=10.0,
                headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
                follow_redirects=True,
            )
            self._tls.http = client
        return client

    def _get_cached(self, key: str, ttl: float) -> Optional[Any]:
        with self._lock:
            item = self._cache.get(key)
            if item and (time.time() - item[0]) < ttl:
                return item[1]
        return None

    def _set_cached(self, key: str, value: Any) -> None:
        with self._lock:
            self._cache[key] = (time.time(), value)

    def _yahoo_chart(self, yahoo_symbol: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """GET the Yahoo chart API, trying the second host when the first one refuses."""
        last_exc: Optional[Exception] = None
        for base in YAHOO_BASES:
            try:
                resp = self._http.get(f"{base}/v8/finance/chart/{yahoo_symbol}", params=params)
                resp.raise_for_status()
                results = (resp.json().get("chart") or {}).get("result") or []
                if results:
                    return results[0]
                last_exc = ValueError(f"Không tìm thấy dữ liệu Yahoo Finance cho mã '{yahoo_symbol}'")
            except Exception as exc:
                last_exc = exc
        raise last_exc or ValueError(f"Yahoo Finance không phản hồi cho mã '{yahoo_symbol}'")

    def _fetch_yahoo_quote(self, yahoo_symbol: str) -> Optional[Dict[str, Any]]:
        """Latest traded price + market state. Small payload, refreshed every ~2s."""
        cache_key = f"yf_quote:{yahoo_symbol}"
        meta = self._get_cached(cache_key, ttl=2.0)
        if meta is None:
            try:
                meta = self._yahoo_chart(
                    yahoo_symbol, {"interval": "1d", "range": "1d", "includePrePost": "true"}
                ).get("meta") or {}
                if not meta.get("regularMarketPrice"):
                    return None
                self._set_cached(cache_key, meta)
            except Exception:
                # Short outage / rate limit: reuse the last quote (it keeps its real timestamp)
                meta = self._get_cached(cache_key, ttl=120.0)
                if meta is None:
                    return None

        now_ts = int(time.time())
        price = float(meta["regularMarketPrice"])
        ts = int(meta.get("regularMarketTime") or now_ts)
        state = _yahoo_market_state(meta, now_ts)
        ext = meta.get("fulldayPrice")
        change = meta.get("regularMarketChangePercent")
        lag = now_ts - ts
        opens_at = int(((meta.get("currentTradingPeriod") or {}).get("regular") or {}).get("start") or 0)
        return {
            "price": price,
            "time": ts,
            "market_state": state,
            "ext_price": float(ext) if ext and state != "REGULAR" and meta.get("hasPrePostMarketData") else None,
            "change_pct": round(float(change), 2) if change is not None else None,
            "next_open": opens_at if state != "REGULAR" and opens_at > now_ts else None,
            # CME/ICE futures and indices are ~10 minutes late on the free feed
            "delay_min": round(lag / 60) if state == "REGULAR" and 300 <= lag <= QUOTE_STALE_AFTER else 0,
        }

    def _fetch_binance_tick(self, binance_symbol: str, spec: Dict[str, Any]) -> Dict[str, Any]:
        cache_key = f"bn_tick:{binance_symbol}"
        cached = self._get_cached(cache_key, ttl=0.4)
        if cached is not None:
            return dict(cached)

        data = None
        last_exc: Optional[Exception] = None
        for base in BINANCE_BASES:
            try:
                resp = self._http.get(
                    f"{base}/api/v3/ticker/bookTicker",
                    params={"symbol": binance_symbol},
                )
                resp.raise_for_status()
                data = resp.json()
                break
            except Exception as exc:
                last_exc = exc

        if data is None:
            # Fallback to Yahoo Finance crypto pair (never geo-blocked on US servers)
            yf_sym = _binance_to_yahoo_symbol(binance_symbol)
            df = self._fetch_yahoo_candles(yf_sym, "M15", count=10)
            raw_bid = float(df["close"].iloc[-1])
            digits = _infer_digits_from_price(raw_bid, int(spec["digits"]))
            point = 10 ** (-digits)
            bid = round(raw_bid, digits)
            ask = round(raw_bid + point * 2, digits)
            tick = {
                "symbol": spec["name"],
                "bid": bid,
                "ask": ask,
                "spread_points": 2,
                "spread_price": round(ask - bid, digits),
                "digits": digits,
                "point": point,
                "time": int(df["time"].iloc[-1]),
                "contract_size": float(spec["contract_size"]),
                "tick_value": float(spec["tick_value"]),
                "tick_size": point,
                "volume_min": 0.01,
                "volume_max": 200.0,
                "volume_step": 0.01,
                "provider_label": f"Yahoo Crypto 24/7 ({yf_sym})",
                "ws_binance_symbol": None,
                "market_closed": False,
                "market_state": "REGULAR",
            }
            self._set_cached(cache_key, tick)
            return dict(tick)

        raw_bid = float(data["bidPrice"])
        raw_ask = float(data["askPrice"])
        digits = _infer_digits_from_price(raw_bid, int(spec["digits"]))
        point = 10 ** (-digits)
        bid = round(raw_bid, digits)
        ask = round(raw_ask, digits)
        spread_price = round(max(ask - bid, 0.0), digits)
        spread_points = int(round(spread_price / point)) if point > 0 else 0

        tick = {
            "symbol": spec["name"],
            "bid": bid,
            "ask": ask,
            "spread_points": spread_points,
            "spread_price": spread_price,
            "digits": digits,
            "point": point,
            "time": int(time.time()),
            "contract_size": float(spec["contract_size"]),
            "tick_value": float(spec["tick_value"]),
            "tick_size": point,
            "volume_min": 0.01,
            "volume_max": 200.0,
            "volume_step": 0.01,
            "provider_label": f"Binance Live 24/7 ({binance_symbol})",
            "ws_binance_symbol": binance_symbol,
            "market_closed": False,
            "market_state": "REGULAR",
        }
        self._set_cached(cache_key, tick)
        return dict(tick)

    def _fetch_binance_candles(
        self, binance_symbol: str, tf: str, count: int = 1000
    ) -> pd.DataFrame:
        interval = BINANCE_INTERVAL_MAP.get(tf.upper(), "15m")
        limit = max(100, min(count, 1000))
        cache_key = f"bn_kline:{binance_symbol}:{interval}:{limit}"
        cached = self._get_cached(cache_key, ttl=4.0)
        if cached is not None:
            return cached.copy()

        rows = None
        for base in BINANCE_BASES:
            try:
                resp = self._http.get(
                    f"{base}/api/v3/klines",
                    params={"symbol": binance_symbol, "interval": interval, "limit": limit},
                )
                resp.raise_for_status()
                rows = resp.json()
                break
            except Exception:
                continue

        if not rows:
            # Fallback to Yahoo Finance crypto pair so US Vercel servers never fail with HTTP 451
            yf_sym = _binance_to_yahoo_symbol(binance_symbol)
            df = self._fetch_yahoo_candles(yf_sym, tf, count=count)
            self._set_cached(cache_key, df)
            return df.copy()

        records = [
            {
                "time": int(r[0]) // 1000,
                "open": float(r[1]),
                "high": float(r[2]),
                "low": float(r[3]),
                "close": float(r[4]),
                "tick_volume": float(r[5]),
            }
            for r in rows
        ]
        df = pd.DataFrame(records)
        self._set_cached(cache_key, df)
        return df.copy()

    def _fetch_swissquote_bbo(self, base: str, quote: str) -> Optional[Dict[str, Any]]:
        cache_key = f"sq_bbo:{base}/{quote}"
        cached = self._get_cached(cache_key, ttl=0.5)
        if cached is not None:
            return dict(cached)
        try:
            url = f"https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/{base}/{quote}"
            resp = self._http.get(url)
            resp.raise_for_status()
            payload = resp.json()
            if not isinstance(payload, list) or not payload:
                return None
            first = payload[0]
            ts_ms = int(first.get("ts", int(time.time() * 1000)))
            profiles = first.get("spreadProfilePrices") or []
            if not profiles:
                return None
            chosen = min(profiles, key=lambda p: float(p.get("ask", 0)) - float(p.get("bid", 0)))
            result = {
                "bid": float(chosen["bid"]),
                "ask": float(chosen["ask"]),
                "ts": ts_ms // 1000,
            }
            self._set_cached(cache_key, result)
            return dict(result)
        except Exception:
            return None

    def _fetch_dnse_vn_candles(
        self, vn_ticker: str, tf: str, count: int = 1000
    ) -> pd.DataFrame:
        """Fetch near real-time Vietnam stock OHLCV from DNSE/Entrade public chart API.
        DNSE returns prices in thousands of VND (e.g., 47.75 = 47,750 VND), so we scale x1000."""
        tf_up = tf.upper()
        resolution, lookback_days = DNSE_INTERVAL_MAP.get(tf_up, ("60", 180))
        ttl = 3.0 if tf_up in ("M1", "M5") else 10.0
        cache_key = f"dnse_chart:{vn_ticker}:{tf_up}"
        cached = self._get_cached(cache_key, ttl=ttl)
        if cached is not None:
            return cached.tail(count).reset_index(drop=True)

        now_ts = int(time.time())
        from_ts = now_ts - lookback_days * 86400
        url = "https://services.entrade.com.vn/chart-api/v2/ohlcs/stock"
        resp = self._http.get(
            url,
            params={
                "from": from_ts,
                "to": now_ts,
                "symbol": vn_ticker,
                "resolution": resolution,
            },
            headers={"referer": "https://www.dnse.com.vn/"},
        )
        resp.raise_for_status()
        body = resp.json()
        ts_list = body.get("t") or []
        opens = body.get("o") or []
        highs = body.get("h") or []
        lows = body.get("l") or []
        closes = body.get("c") or []
        vols = body.get("v") or []

        n = min(len(ts_list), len(opens), len(highs), len(lows), len(closes))
        if n == 0:
            raise ValueError(f"DNSE không trả về dữ liệu cho mã {vn_ticker}")

        records = []
        for i in range(n):
            o, h, l, c = opens[i], highs[i], lows[i], closes[i]
            if o is None or h is None or l is None or c is None:
                continue
            v = vols[i] if i < len(vols) and vols[i] is not None else 0
            # Scale from thousand-VND to VND
            records.append(
                {
                    "time": int(ts_list[i]),
                    "open": round(float(o) * 1000.0, 0),
                    "high": round(float(h) * 1000.0, 0),
                    "low": round(float(l) * 1000.0, 0),
                    "close": round(float(c) * 1000.0, 0),
                    "tick_volume": float(v),
                }
            )

        if not records:
            raise ValueError(f"Không có nến hợp lệ từ DNSE cho {vn_ticker}")

        df = pd.DataFrame(records).drop_duplicates(subset=["time"]).sort_values("time").reset_index(drop=True)

        if tf_up == "H4":
            dt_idx = pd.to_datetime(df["time"], unit="s", utc=True)
            tmp = df.set_index(dt_idx)
            agg = (
                tmp.resample("4h")
                .agg(
                    {
                        "open": "first",
                        "high": "max",
                        "low": "min",
                        "close": "last",
                        "tick_volume": "sum",
                    }
                )
                .dropna()
            )
            agg["time"] = (
                (agg.index - pd.Timestamp("1970-01-01", tz="UTC")) // pd.Timedelta("1s")
            ).astype("int64")
            df = agg[["time", "open", "high", "low", "close", "tick_volume"]].reset_index(drop=True)

        self._set_cached(cache_key, df)
        return df.tail(count).reset_index(drop=True)

    def _fetch_yahoo_candles(
        self, yahoo_symbol: str, tf: str, count: int = 1000
    ) -> pd.DataFrame:
        interval, period = YAHOO_INTERVAL_MAP.get(tf.upper(), ("15m", "1mo"))
        cache_key = f"yf_chart:{yahoo_symbol}:{tf.upper()}"
        # The cache always holds the FULL history; each caller trims its own copy.
        cached = self._get_cached(cache_key, ttl=15.0)
        if cached is not None:
            return cached.tail(count).reset_index(drop=True)

        try:
            try:
                res = self._yahoo_chart(yahoo_symbol, {"interval": interval, "range": period})
            except Exception:
                # Fallback if a specific symbol doesn't support 1mo at 5m
                if period != "1mo":
                    raise
                res = self._yahoo_chart(yahoo_symbol, {"interval": interval, "range": "5d"})
        except Exception:
            stale = self._get_cached(cache_key, ttl=600.0)
            if stale is not None:
                return stale.tail(count).reset_index(drop=True)
            raise

        timestamps = res.get("timestamp") or []
        quote = (res.get("indicators", {}).get("quote") or [{}])[0]
        opens = quote.get("open") or []
        highs = quote.get("high") or []
        lows = quote.get("low") or []
        closes = quote.get("close") or []
        volumes = quote.get("volume") or []

        records = []
        for i in range(min(len(timestamps), len(closes))):
            o, h, l, c = opens[i], highs[i], lows[i], closes[i]
            if o is None or h is None or l is None or c is None:
                continue
            v = volumes[i] if i < len(volumes) and volumes[i] is not None else 0
            records.append(
                {
                    "time": int(timestamps[i]),
                    "open": float(o),
                    "high": float(h),
                    "low": float(l),
                    "close": float(c),
                    "tick_volume": float(v),
                }
            )

        if not records:
            raise ValueError(f"Không có dữ liệu nến hợp lệ cho {yahoo_symbol} ({tf})")

        # Yahoo appends the latest trade as an extra flat "bar" that is not on the bar grid.
        # Fold it into the real bar, otherwise the unfinished candle is treated as closed.
        bar_sec = YAHOO_BAR_SECONDS.get(tf.upper())
        if bar_sec and len(records) >= 2:
            prev, last = records[-2], records[-1]
            gap = last["time"] - prev["time"]
            is_trade = (
                last["tick_volume"] == 0
                and last["open"] == last["high"] == last["low"] == last["close"]
                and last["time"] == int((res.get("meta") or {}).get("regularMarketTime") or 0)
            )
            at_close = gap == bar_sec and _yahoo_market_state(res.get("meta") or {}, int(time.time())) != "REGULAR"
            if is_trade and (0 < gap < bar_sec or at_close):
                prev["high"] = max(prev["high"], last["close"])
                prev["low"] = min(prev["low"], last["close"])
                prev["close"] = last["close"]
                records.pop()

        df = pd.DataFrame(records).drop_duplicates(subset=["time"]).sort_values("time").reset_index(drop=True)

        if tf.upper() == "H4":
            dt_idx = pd.to_datetime(df["time"], unit="s", utc=True)
            tmp = df.set_index(dt_idx)
            agg = (
                tmp.resample("4h")
                .agg(
                    {
                        "open": "first",
                        "high": "max",
                        "low": "min",
                        "close": "last",
                        "tick_volume": "sum",
                    }
                )
                .dropna()
            )
            agg["time"] = (
                (agg.index - pd.Timestamp("1970-01-01", tz="UTC")) // pd.Timedelta("1s")
            ).astype("int64")
            df = agg[["time", "open", "high", "low", "close", "tick_volume"]].reset_index(drop=True)

        self._set_cached(cache_key, df)
        return df.tail(count).reset_index(drop=True)

    def get_bundle(
        self,
        symbol: str,
        entry_tf: str = "M15",
        trend_tf: str = "H1",
        count: int = 1000,
        force_gold_247: bool = False,
        exness_price_ref: Optional[float] = None,
    ) -> Dict[str, Any]:
        spec = resolve_public_spec(symbol, force_gold_247=force_gold_247)
        digits = int(spec["digits"])
        point = float(spec["point"])

        if spec["kind"] == "binance":
            bn_sym = spec["binance"]
            entry_df = self._fetch_binance_candles(bn_sym, entry_tf, count)
            trend_df = self._fetch_binance_candles(bn_sym, trend_tf, count)
            tick = self._fetch_binance_tick(bn_sym, spec)
            digits = int(tick["digits"])
            basis_offset = 0.0
            source_note = (
                "Dữ liệu Vàng số PAXG/USDT trực tiếp 24/7 từ Binance (chạy cả cuối tuần & ngày lễ)."
                if bn_sym == "PAXGUSDT"
                else f"Dữ liệu {bn_sym} trực tiếp 24/7 từ Binance (không cần đăng nhập)."
            )
        else:
            yf_sym = spec["yahoo"]
            is_vn_stock = yf_sym.upper().endswith(".VN")
            used_dnse = False
            if is_vn_stock:
                vn_code = yf_sym.upper().replace(".VN", "")
                try:
                    entry_df = self._fetch_dnse_vn_candles(vn_code, entry_tf, count)
                    trend_df = self._fetch_dnse_vn_candles(vn_code, trend_tf, count)
                    if len(entry_df) >= 60 and len(trend_df) >= 60:
                        used_dnse = True
                        digits = 0
                        point = 1.0
                except Exception:
                    used_dnse = False

            if not used_dnse:
                entry_df = self._fetch_yahoo_candles(yf_sym, entry_tf, count)
                trend_df = self._fetch_yahoo_candles(yf_sym, trend_tf, count)

            sq_quote = None
            if spec.get("swissquote"):
                base, q = spec["swissquote"]
                sq_quote = self._fetch_swissquote_bbo(base, q)

            last_close = float(entry_df["close"].iloc[-1])
            last_bar_ts = int(entry_df["time"].iloc[-1])
            now_ts = int(time.time())
            extra: Dict[str, Any] = {}
            yq = None if (sq_quote is not None or used_dnse) else self._fetch_yahoo_quote(yf_sym)

            if sq_quote is not None:
                bid = round(float(sq_quote["bid"]), digits)
                ask = round(float(sq_quote["ask"]), digits)
                mid = (bid + ask) / 2.0
                basis_offset = mid - last_close
                for df_part in (entry_df, trend_df):
                    for col in ("open", "high", "low", "close"):
                        df_part[col] = (df_part[col] + basis_offset).round(digits)
                tick_ts = int(sq_quote["ts"])
                market_closed = (now_ts - max(tick_ts, last_bar_ts)) > 7200
                provider_label = f"Spot {spec['name']} (Swissquote + {yf_sym})"
            elif used_dnse:
                bid = round(last_close, 0)
                ask = round(last_close, 0)
                basis_offset = 0.0
                tick_ts = last_bar_ts
                extra["market_state"] = _vn_market_state(last_bar_ts, now_ts)
                extra["next_open"] = _vn_next_open(extra["market_state"], now_ts)
                market_closed = extra["market_state"] == "CLOSED"
                provider_label = f"DNSE Real-Time ({yf_sym.replace('.VN', '')} • HOSE/VN)"
            elif yq is not None:
                bid = round(yq["price"], digits)
                ask = round(yq["price"] + point * 5, digits)
                basis_offset = 0.0
                tick_ts = yq["time"]
                extra = {k: yq[k] for k in ("market_state", "ext_price", "change_pct", "delay_min", "next_open")}
                market_closed = yq["market_state"] != "REGULAR"
                provider_label = f"Yahoo Finance ({yf_sym})"
            else:
                bid = round(last_close, digits)
                ask = round(last_close + point * 5, digits)
                basis_offset = 0.0
                tick_ts = last_bar_ts
                # last_bar_ts is the bar's START, so allow for the bar's own length
                bar_len = TIMEFRAME_MINUTES.get(entry_tf.upper(), 15) * 60
                market_closed = (now_ts - last_bar_ts) > 7200 + bar_len
                provider_label = f"Yahoo Finance ({yf_sym})"

            spread_price = round(max(ask - bid, 0.0), digits)
            spread_points = int(round(spread_price / point)) if point > 0 else 0
            tick = {
                "symbol": spec["name"],
                "bid": bid,
                "ask": ask,
                "spread_points": spread_points,
                "spread_price": spread_price,
                "digits": digits,
                "point": point,
                "time": tick_ts,
                "contract_size": float(spec["contract_size"]),
                "tick_value": float(spec["tick_value"]),
                "tick_size": float(spec["tick_size"]),
                "volume_min": 0.01,
                "volume_max": 200.0,
                "volume_step": 0.01,
                "provider_label": provider_label,
                "ws_binance_symbol": None,
                "market_closed": market_closed,
                "market_state": "CLOSED" if market_closed else "REGULAR",
                **extra,
            }
            if market_closed:
                source_note = (
                    f"Thị trường {spec['name']} hiện đang tạm nghỉ (lễ hoặc cuối tuần) — đang hiển thị dữ liệu lịch sử đến phiên đóng cửa gần nhất. "
                    "Bạn có thể bấm xem Vàng 24/7 (PAXG/USDT) hoặc các mã Crypto 24/7 để theo dõi nến chạy trực tiếp ngay lúc này."
                )
            else:
                source_note = f"Dữ liệu {provider_label} trực tiếp miễn phí (không cần đăng nhập MT5)."

        user_offset = 0.0
        if exness_price_ref is not None and exness_price_ref > 0:
            current_mid = (float(tick["bid"]) + float(tick["ask"])) / 2.0
            user_offset = round(float(exness_price_ref) - current_mid, digits)
            if abs(user_offset) > 0:
                for df_part in (entry_df, trend_df):
                    for col in ("open", "high", "low", "close"):
                        df_part[col] = (df_part[col] + user_offset).round(digits)
                tick["bid"] = round(float(tick["bid"]) + user_offset, digits)
                tick["ask"] = round(float(tick["ask"]) + user_offset, digits)

        return {
            "entry_df": entry_df,
            "trend_df": trend_df,
            "tick": tick,
            "spec": spec,
            "provider_label": tick["provider_label"],
            "market_closed": tick["market_closed"],
            "basis_offset": round(basis_offset, digits),
            "user_offset": round(user_offset, digits),
            "source_note": source_note,
        }

    def get_live_tick(self, symbol: str) -> Optional[Dict[str, Any]]:
        """Fast tick-only quote lookup for real-time paper trade PnL tracking."""
        spec = resolve_public_spec(symbol, force_gold_247=(symbol.upper() == "PAXGUSDT"))
        digits = int(spec["digits"])
        point = float(spec["point"])
        if spec["kind"] == "binance":
            return self._fetch_binance_tick(spec["binance"], spec)
        if spec.get("swissquote"):
            base, q = spec["swissquote"]
            sq = self._fetch_swissquote_bbo(base, q)
            if sq:
                bid = round(float(sq["bid"]), digits)
                ask = round(float(sq["ask"]), digits)
                spread_price = round(max(ask - bid, 0.0), digits)
                spread_points = int(round(spread_price / point)) if point > 0 else 0
                return {
                    "symbol": spec["name"],
                    "bid": bid,
                    "ask": ask,
                    "spread_points": spread_points,
                    "spread_price": spread_price,
                    "digits": digits,
                    "point": point,
                    "time": int(sq.get("ts", time.time())),
                    "market_state": "REGULAR" if time.time() - sq["ts"] <= 7200 else "CLOSED",
                    "tick_value": float(spec["tick_value"]),
                    "tick_size": float(spec["tick_size"]),
                    "ws_binance_symbol": None,
                }
        # Vietnam stocks: fast near real-time 1m quote from DNSE before Yahoo fallback
        yf_sym = str(spec.get("yahoo") or "")
        if yf_sym.upper().endswith(".VN"):
            vn_code = yf_sym.upper().replace(".VN", "")
            try:
                vn_df = self._fetch_dnse_vn_candles(vn_code, "M1", count=5)
                last_close = round(float(vn_df["close"].iloc[-1]), 0)
                vn_now = int(time.time())
                vn_state = _vn_market_state(int(vn_df["time"].iloc[-1]), vn_now)
                return {
                    "symbol": spec["name"],
                    "bid": last_close,
                    "ask": last_close,
                    "spread_points": 0,
                    "spread_price": 0.0,
                    "digits": 0,
                    "point": 1.0,
                    "time": int(vn_df["time"].iloc[-1]),
                    "market_state": vn_state,
                    "next_open": _vn_next_open(vn_state, vn_now),
                    "tick_value": float(spec["tick_value"]),
                    "tick_size": float(spec["tick_size"]),
                    "ws_binance_symbol": None,
                }
            except Exception:
                pass

        # US stocks, indices, oil...: latest trade; candle close only if the quote is unavailable
        yq = self._fetch_yahoo_quote(spec["yahoo"])
        if yq is None:
            df = self._fetch_yahoo_candles(spec["yahoo"], "M15", count=10)
            yq = {"price": float(df["close"].iloc[-1]), "time": int(df["time"].iloc[-1])}
        bid = round(yq["price"], digits)
        ask = round(bid + point * 5, digits)
        spread_price = round(max(ask - bid, 0.0), digits)
        return {
            "symbol": spec["name"],
            "bid": bid,
            "ask": ask,
            "spread_points": int(round(spread_price / point)) if point > 0 else 0,
            "spread_price": spread_price,
            "digits": digits,
            "point": point,
            "time": yq["time"],
            "tick_value": float(spec["tick_value"]),
            "tick_size": float(spec["tick_size"]),
            "ws_binance_symbol": None,
            "market_state": yq.get("market_state"),
            "ext_price": yq.get("ext_price"),
            "change_pct": yq.get("change_pct"),
            "delay_min": yq.get("delay_min", 0),
            "next_open": yq.get("next_open"),
        }

    def list_categories(self) -> List[Dict[str, str]]:
        return list(PUBLIC_CATEGORIES)

    def list_symbols(self, category: Optional[str] = None) -> List[Dict[str, Any]]:
        items = PUBLIC_SYMBOL_CATALOG
        if category and category != "all":
            items = [s for s in items if s["category"] == category]
        return [
            {
                "name": s["name"],
                "short": s["short"],
                "category": s["category"],
                "description": s["description"],
                "visible": True,
                "digits": s["digits"],
            }
            for s in items
        ]
