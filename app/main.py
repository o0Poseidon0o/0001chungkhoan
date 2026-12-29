from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
import os
import threading
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Query, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.ai_analyst import (
    AISettingsStore,
    generate_ai_analysis,
    generate_ai_journal_review,
    test_ai_connection,
)
from app.alerts import AlertManager
from app.analyzer import analyze_market, _build_trade_plan
from app.backtester import run_backtest
from app.config import DEFAULT_CONFIG, DEFAULT_SYMBOL_QUERY, TIMEFRAME_MINUTES
from app.demo_data import generate_demo_candles, generate_demo_tick
from app.mt5_client import MT5ReadOnlyClient
from app.paper_trader import PaperTradingEngine
from app.paths import get_data_dir
from app.public_feed import PublicMarketFeed
from app.self_learner import train_symbol_ai_model

DATA_DIR = get_data_dir()
ALERT_STORE = os.path.join(DATA_DIR, "alerts.json")
PAPER_STORE = os.path.join(DATA_DIR, "paper_trades.json")
AI_SETTINGS_STORE = os.path.join(DATA_DIR, "ai_settings.json")

mt5_client = MT5ReadOnlyClient()
public_feed = PublicMarketFeed()
alert_manager = AlertManager(store_path=ALERT_STORE)
paper_engine = PaperTradingEngine(store_path=PAPER_STORE, default_balance=10000.0)
ai_settings = AISettingsStore(store_path=AI_SETTINGS_STORE)


class AISettingsUpdateRequest(BaseModel):
    provider: str = Field(default="gemini")
    api_key: Optional[str] = Field(default=None)
    model: Optional[str] = Field(default=None)
    base_url: Optional[str] = Field(default=None)
    clear_key: bool = Field(default=False)


class AIAnalyzeRequest(BaseModel):
    symbol: str = Field(default=DEFAULT_SYMBOL_QUERY, max_length=32)
    entry_tf: str = Field(default="M15")
    trend_tf: str = Field(default="H1")
    balance: float = Field(default=1000.0, gt=0)
    risk_pct: float = Field(default=1.0, gt=0.05, le=20.0)
    source: str = Field(default="auto")
    question: Optional[str] = Field(default=None, max_length=600)
    demo: bool = Field(default=False)
    scenario: str = Field(default="uptrend")
    exness_price: Optional[float] = Field(default=None, gt=0)
    ai_provider: Optional[str] = Field(default=None, max_length=32)
    ai_api_key: Optional[str] = Field(default=None, max_length=256)
    ai_model: Optional[str] = Field(default=None, max_length=128)
    ai_base_url: Optional[str] = Field(default=None, max_length=256)
    learning_context: Optional[str] = Field(default=None, max_length=2500)


class AITestRequest(BaseModel):
    ai_provider: str = Field(default="gemini", max_length=32)
    ai_api_key: str = Field(default="", max_length=256)
    ai_model: Optional[str] = Field(default=None, max_length=128)
    ai_base_url: Optional[str] = Field(default=None, max_length=256)


class AIJournalReviewRequest(BaseModel):
    journal_summary: str = Field(..., min_length=10, max_length=4000)
    ai_provider: Optional[str] = Field(default=None, max_length=32)
    ai_api_key: Optional[str] = Field(default=None, max_length=256)
    ai_model: Optional[str] = Field(default=None, max_length=128)
    ai_base_url: Optional[str] = Field(default=None, max_length=256)


class AutoPlanRequest(BaseModel):
    category: str = Field(default="vn_stocks")
    entry_tf: str = Field(default="H4")
    trend_tf: str = Field(default="D1")
    max_trades: int = Field(default=3, ge=1, le=6)
    min_score: int = Field(default=30, ge=15, le=80)
    require_mtf_aligned: bool = Field(default=False)
    exclude_symbols: List[str] = Field(default_factory=list)
    risk_pct: float = Field(default=1.5, gt=0.1, le=10.0)
    balance: float = Field(default=10000.0, gt=0)


class TrainSymbolRequest(BaseModel):
    symbol: str = Field(default="FPT.VN", max_length=32)
    entry_tf: str = Field(default="H4")
    trend_tf: str = Field(default="D1")
    direction_pref: str = Field(default="auto")  # auto | BUY_ONLY | BOTH
    demo: bool = Field(default=False)
    scenario: str = Field(default="uptrend")


class PaperOpenRequest(BaseModel):
    symbol: str = Field(default=DEFAULT_SYMBOL_QUERY, max_length=32)
    direction: Optional[str] = Field(default=None)  # None = follow AI verdict
    entry_tf: str = Field(default="M15")
    trend_tf: str = Field(default="H1")
    risk_pct: float = Field(default=1.0, gt=0.05, le=10.0)
    source: str = Field(default="auto")


class PaperAutoRequest(BaseModel):
    category: str = Field(default="live_247")  # live_247 | commodities | forex | crypto | indices | stocks
    max_trades: int = Field(default=4, ge=1, le=6)
    entry_tf: str = Field(default="M15")
    trend_tf: str = Field(default="H1")
    risk_pct: float = Field(default=1.0, gt=0.05, le=10.0)


class PaperResetRequest(BaseModel):
    initial_balance: float = Field(default=10000.0, ge=100.0, le=1000000.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Check MT5 asynchronously in background on desktop Windows; skip on Vercel serverless
    if not os.environ.get("VERCEL"):
        threading.Thread(target=mt5_client.connect, daemon=True).start()
    yield
    if not os.environ.get("VERCEL"):
        mt5_client.shutdown()


app = FastAPI(
    title="StockSense Academy — Multi-Market & Stock Learning API",
    description="Educational Stock & Multi-Market Technical Analysis, AI Tutor, Backtesting & Paper Trading API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
def api_root() -> Dict[str, Any]:
    return {
        "service": "StockSense Academy API",
        "status": "ok",
        "version": "2.0.0",
        "docs": "/docs",
    }


@app.get("/api/status")
def api_status() -> Dict[str, Any]:
    return {
        "mt5": mt5_client.get_status(),
        "public_feed_available": True,
        "config": {
            "default_entry_tf": DEFAULT_CONFIG.entry_tf,
            "default_trend_tf": DEFAULT_CONFIG.trend_tf,
            "supported_entry_tfs": DEFAULT_CONFIG.supported_entry_tfs,
            "supported_trend_tfs": DEFAULT_CONFIG.supported_trend_tfs,
            "default_risk_pct": DEFAULT_CONFIG.default_risk_pct,
        },
    }


@app.post("/api/reconnect")
def api_reconnect(terminal_path: Optional[str] = None) -> Dict[str, Any]:
    status = mt5_client.connect(terminal_path=terminal_path, force=True)
    return {"mt5": status}


@app.get("/api/symbols")
def api_symbols(
    q: str = Query(default="", max_length=32),
    category: str = Query(default="all", max_length=24),
) -> Dict[str, Any]:
    categories = public_feed.list_categories()
    if mt5_client.is_connected and q.strip():
        return {
            "connected": True,
            "source": "mt5",
            "categories": categories,
            "symbols": mt5_client.search_symbols(query=q, limit=30),
        }
    catalog = public_feed.list_symbols(category=category)
    if q.strip():
        needle = q.strip().upper()
        filtered = [
            s
            for s in catalog
            if needle in s["name"].upper()
            or needle in s.get("short", "").upper()
            or needle in s["description"].upper()
        ]
        if filtered:
            catalog = filtered
    return {
        "connected": mt5_client.is_connected,
        "source": "public",
        "categories": categories,
        "symbols": catalog,
    }


@app.get("/api/scan")
def api_scan(
    category: str = Query(default="commodities", max_length=24),
    entry_tf: str = Query(default=DEFAULT_CONFIG.entry_tf),
    trend_tf: str = Query(default=DEFAULT_CONFIG.trend_tf),
) -> Dict[str, Any]:
    """Scan all symbols in a market category in parallel and rank live opportunities."""
    etf = entry_tf.upper()
    ttf = trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    symbols = public_feed.list_symbols(category=category)[:10]
    if not symbols:
        return {"category": category, "entry_tf": etf, "trend_tf": ttf, "items": []}

    def _scan_one(item: Dict[str, Any]) -> Dict[str, Any]:
        sym = item["name"]
        try:
            bundle = public_feed.get_bundle(
                symbol=sym,
                entry_tf=etf,
                trend_tf=ttf,
                count=320,
                force_gold_247=(sym == "PAXGUSDT"),
            )
            res = analyze_market(
                entry_df=bundle["entry_df"],
                trend_df=bundle["trend_df"],
                tick=bundle["tick"],
                entry_tf=etf,
                trend_tf=ttf,
            )
            return {
                "symbol": sym,
                "short": item.get("short", sym),
                "category": item.get("category", category),
                "description": item.get("description", ""),
                "bid": res["tick"]["bid"],
                "ask": res["tick"]["ask"],
                "digits": res["tick"]["digits"],
                "verdict": res["verdict"],
                "verdict_label": res["verdict_label"],
                "score": res["score"],
                "htf_bias": res["htf"]["bias"],
                "htf_label": res["htf"]["bias_label"],
                "rsi": res["indicators"]["rsi"],
                "atr": res["indicators"]["atr"],
                "mtf_aligned": res["mtf_aligned"],
                "market_closed": bundle["market_closed"],
                "headline": res["beginner_summary"]["headline"],
                "ok": True,
            }
        except Exception as exc:
            return {
                "symbol": sym,
                "short": item.get("short", sym),
                "category": item.get("category", category),
                "ok": False,
                "error": str(exc),
                "score": 0,
            }

    results: List[Dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(_scan_one, item) for item in symbols]
        for fut in as_completed(futures):
            results.append(fut.result())

    # Rank strongest actionable signals first
    results.sort(key=lambda r: (0 if r.get("ok") else 1, -abs(int(r.get("score", 0))), r["symbol"]))
    return {
        "category": category,
        "entry_tf": etf,
        "trend_tf": ttf,
        "items": results,
    }


@app.get("/api/analysis")
def api_analysis(
    response: Response,
    symbol: str = Query(default=DEFAULT_SYMBOL_QUERY, max_length=32),
    entry_tf: str = Query(default=DEFAULT_CONFIG.entry_tf),
    trend_tf: str = Query(default=DEFAULT_CONFIG.trend_tf),
    balance: float = Query(default=DEFAULT_CONFIG.default_balance, gt=0),
    risk_pct: float = Query(default=DEFAULT_CONFIG.default_risk_pct, gt=0, le=20),
    source: str = Query(default="auto"),
    demo: bool = Query(default=False),
    scenario: str = Query(default="uptrend"),
    exness_price: Optional[float] = Query(default=None, gt=0),
) -> Dict[str, Any]:
    etf = entry_tf.upper()
    ttf = trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    effective_source = "demo" if demo else source.lower().strip()
    if effective_source not in ("auto", "mt5", "public_spot", "public_247", "demo"):
        effective_source = "auto"

    # Resolve AUTO: use MT5 ONLY if already connected (never block live web feed waiting on MT5 IPC)
    if effective_source == "auto":
        effective_source = "mt5" if mt5_client.is_connected else "public_spot"

    mt5_status = mt5_client.get_status()

    # --- Mode 1: Exness MetaTrader 5 Live ---
    if effective_source == "mt5":
        if not mt5_client.ensure_connected():
            mt5_status = mt5_client.get_status()
            return {
                "connected": False,
                "active_source": "mt5",
                "provider_label": "Chưa kết nối Exness MT5",
                "market_closed": False,
                "source_note": mt5_status.get("error", ""),
                "is_demo": False,
                "mt5": mt5_status,
                "analysis": None,
                "new_alert": None,
                "alerts": alert_manager.list_alerts(limit=30),
            }

        resolved = mt5_client.resolve_symbol(symbol)
        if not resolved:
            raise HTTPException(
                status_code=404,
                detail=f"Không tìm thấy mã '{symbol}' trên tài khoản Exness MT5 của bạn.",
            )

        tick = mt5_client.get_tick(resolved)
        entry_df = mt5_client.get_rates(resolved, etf, count=DEFAULT_CONFIG.bars_count)
        trend_df = mt5_client.get_rates(resolved, ttf, count=DEFAULT_CONFIG.bars_count)
        if tick is None or entry_df is None or trend_df is None:
            raise HTTPException(
                status_code=503,
                detail=f"MT5 chưa tải đủ dữ liệu nến cho {resolved} ({etf}/{ttf}).",
            )

        account = mt5_client.get_account_info()
        effective_balance = balance
        if account and balance == DEFAULT_CONFIG.default_balance and account.get("balance", 0) > 0:
            effective_balance = float(account["balance"])

        analysis = analyze_market(
            entry_df=entry_df,
            trend_df=trend_df,
            tick=tick,
            entry_tf=etf,
            trend_tf=ttf,
            balance=effective_balance,
            risk_pct=risk_pct,
        )
        new_alert = alert_manager.evaluate(analysis, is_demo=False)
        return {
            "connected": True,
            "active_source": "mt5",
            "provider_label": f"Exness MT5 Live ({account['server']})" if account else "Exness MT5 Live",
            "market_closed": False,
            "source_note": "Đang đọc trực tiếp giá & spread từ phần mềm Exness MT5 (Read-Only).",
            "user_offset": 0.0,
            "is_demo": False,
            "mt5": mt5_client.get_status(),
            "analysis": analysis,
            "new_alert": new_alert,
            "alerts": alert_manager.list_alerts(limit=30),
        }

    # --- Mode 2: Zero-Login Public Live Feed (Spot XAU/USD or 24/7 PAXGUSDT) ---
    if effective_source in ("public_spot", "public_247"):
        force_247 = effective_source == "public_247"
        try:
            bundle = public_feed.get_bundle(
                symbol=symbol,
                entry_tf=etf,
                trend_tf=ttf,
                count=DEFAULT_CONFIG.bars_count,
                force_gold_247=force_247,
                exness_price_ref=exness_price,
            )
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Không tải được dữ liệu thị trường công khai ({exc}). Hãy kiểm tra kết nối Internet hoặc thử chuyển sang nguồn Vàng 24/7 / Demo.",
            ) from exc

        analysis = analyze_market(
            entry_df=bundle["entry_df"],
            trend_df=bundle["trend_df"],
            tick=bundle["tick"],
            entry_tf=etf,
            trend_tf=ttf,
            balance=balance,
            risk_pct=risk_pct,
        )
        new_alert = alert_manager.evaluate(analysis, is_demo=False)
        # Let Vercel's CDN share one answer between viewers (keeps Yahoo from rate-limiting us)
        response.headers["Cache-Control"] = "public, max-age=0, s-maxage=10"
        return {
            "connected": True,
            "active_source": effective_source,
            "provider_label": bundle["provider_label"],
            "market_closed": bundle["market_closed"],
            "source_note": bundle["source_note"],
            "user_offset": bundle["user_offset"],
            "basis_offset": bundle["basis_offset"],
            "is_demo": False,
            "mt5": mt5_status,
            "analysis": analysis,
            "new_alert": new_alert,
            "alerts": alert_manager.list_alerts(limit=30),
        }

    # --- Mode 3: Offline Demo Preview ---
    entry_df = generate_demo_candles(tf=etf, count=DEFAULT_CONFIG.bars_count, scenario=scenario)
    trend_df = generate_demo_candles(tf=ttf, count=DEFAULT_CONFIG.bars_count, scenario=scenario)
    tick = generate_demo_tick(float(entry_df.iloc[-1]["close"]))
    analysis = analyze_market(
        entry_df=entry_df,
        trend_df=trend_df,
        tick=tick,
        entry_tf=etf,
        trend_tf=ttf,
        balance=balance,
        risk_pct=risk_pct,
    )
    new_alert = alert_manager.evaluate(analysis, is_demo=True)
    return {
        "connected": False,
        "active_source": "demo",
        "provider_label": "Demo Preview (Dữ liệu mô phỏng)",
        "market_closed": False,
        "source_note": "Chế độ mô phỏng để thử biểu đồ và chuông cảnh báo.",
        "user_offset": 0.0,
        "is_demo": True,
        "demo_scenario": scenario,
        "mt5": mt5_status,
        "analysis": analysis,
        "new_alert": new_alert,
        "alerts": alert_manager.list_alerts(limit=30),
    }


@app.get("/api/tick")
def api_tick(
    response: Response,
    symbol: str = Query(default=DEFAULT_SYMBOL_QUERY, max_length=32),
    source: str = Query(default="auto"),
    offset: float = Query(default=0.0),
) -> Dict[str, Any]:
    """Ultra-lightweight sub-second live tick endpoint for rapid price updates."""
    eff = source.lower().strip()
    if eff == "auto":
        eff = "mt5" if mt5_client.is_connected else "public_spot"

    if eff == "demo":
        # Gentle synthetic live tick for demo preview mode
        import math, time
        base = 2735.0 + math.sin(time.time() * 2.1) * 1.35 + math.cos(time.time() * 4.7) * 0.42
        bid = round(base, 2)
        ask = round(bid + 0.22, 2)
        return {
            "symbol": "XAUUSDm (DEMO)",
            "bid": bid,
            "ask": ask,
            "spread_points": 22,
            "spread_price": 0.22,
            "digits": 2,
            "time": int(time.time()),
            "ws_binance_symbol": None,
        }

    if eff == "mt5" and mt5_client.is_connected:
        tick = mt5_client.get_tick(symbol)
        if tick:
            return tick

    sym_req = "PAXGUSDT" if eff == "public_247" and symbol.upper().startswith("XAU") else symbol
    tick = public_feed.get_live_tick(sym_req)
    if not tick:
        raise HTTPException(status_code=503, detail="Chưa lấy được tick giá.")

    response.headers["Cache-Control"] = "public, max-age=0, s-maxage=2"
    digits = int(tick.get("digits", 2))
    if abs(offset) > 0:
        tick = dict(tick)
        tick["bid"] = round(float(tick["bid"]) + offset, digits)
        tick["ask"] = round(float(tick["ask"]) + offset, digits)
    return tick


@app.get("/api/quotes")
def api_quotes(
    response: Response,
    symbols: str = Query(default="", max_length=400),
) -> Dict[str, Any]:
    """Batch live tick endpoint for browser-persisted paper trading portfolios."""
    raw_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    unique_syms = list(dict.fromkeys(raw_list))[:20]
    if not unique_syms:
        return {"quotes": {}}

    def _fetch_one(sym: str) -> tuple[str, Optional[Dict[str, Any]]]:
        try:
            return sym, public_feed.get_live_tick(sym)
        except Exception:
            return sym, None

    quotes: Dict[str, Any] = {}
    with ThreadPoolExecutor(max_workers=min(6, len(unique_syms))) as pool:
        for sym, tick in pool.map(_fetch_one, unique_syms):
            if tick is not None:
                quotes[sym] = tick
    if quotes:
        response.headers["Cache-Control"] = "public, max-age=0, s-maxage=3"
    return {"quotes": quotes}


@app.get("/api/alerts")
def api_alerts(limit: int = Query(default=30, ge=1, le=100)) -> Dict[str, Any]:
    return {"alerts": alert_manager.list_alerts(limit=limit)}


@app.delete("/api/alerts")
def api_clear_alerts() -> Dict[str, Any]:
    alert_manager.clear()
    return {"ok": True, "alerts": []}


def _fetch_live_tick_for_paper(symbol: str) -> Optional[Dict[str, Any]]:
    if mt5_client.is_connected:
        t = mt5_client.get_tick(symbol)
        if t:
            return t
    return public_feed.get_live_tick(symbol)


@app.get("/api/backtest")
def api_backtest(
    symbol: str = Query(default=DEFAULT_SYMBOL_QUERY, max_length=32),
    entry_tf: str = Query(default=DEFAULT_CONFIG.entry_tf),
    trend_tf: str = Query(default=DEFAULT_CONFIG.trend_tf),
    balance: float = Query(default=1000.0, gt=0),
    risk_pct: float = Query(default=1.0, gt=0.05, le=10.0),
    min_score: int = Query(default=30, ge=15, le=80),
    tp_rr: float = Query(default=1.5, ge=1.0, le=4.0),
    source: str = Query(default="auto"),
    demo: bool = Query(default=False),
    scenario: str = Query(default="uptrend"),
) -> Dict[str, Any]:
    etf = entry_tf.upper()
    ttf = trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    eff_source = "demo" if demo else source.lower().strip()
    if eff_source == "auto":
        eff_source = "mt5" if mt5_client.is_connected else "public_spot"

    if eff_source == "demo":
        entry_df = generate_demo_candles(tf=etf, count=600, scenario=scenario)
        trend_df = generate_demo_candles(tf=ttf, count=400, scenario=scenario)
        tick = generate_demo_tick(float(entry_df.iloc[-1]["close"]))
    elif eff_source == "mt5" and mt5_client.ensure_connected():
        resolved = mt5_client.resolve_symbol(symbol)
        if not resolved:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy mã '{symbol}' trên MT5.")
        tick = mt5_client.get_tick(resolved)
        entry_df = mt5_client.get_rates(resolved, etf, count=1000)
        trend_df = mt5_client.get_rates(resolved, ttf, count=600)
        if tick is None or entry_df is None or trend_df is None:
            raise HTTPException(status_code=503, detail="MT5 chưa có đủ dữ liệu lịch sử.")
    else:
        try:
            bundle = public_feed.get_bundle(
                symbol=symbol,
                entry_tf=etf,
                trend_tf=ttf,
                count=1000,
                force_gold_247=(eff_source == "public_247" or symbol.upper() == "PAXGUSDT"),
            )
            entry_df = bundle["entry_df"]
            trend_df = bundle["trend_df"]
            tick = bundle["tick"]
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Lỗi tải dữ liệu kiểm chứng: {exc}") from exc

    try:
        return run_backtest(
            entry_df=entry_df,
            trend_df=trend_df,
            tick=tick,
            entry_tf=etf,
            trend_tf=ttf,
            initial_balance=balance,
            risk_pct=risk_pct,
            min_score=min_score,
            tp_rr=tp_rr,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/paper/portfolio")
def api_paper_portfolio(sync: bool = Query(default=True)) -> Dict[str, Any]:
    if not sync:
        return paper_engine.get_report()
    return paper_engine.sync_prices(_fetch_live_tick_for_paper)


@app.post("/api/paper/open")
def api_paper_open(req: PaperOpenRequest) -> Dict[str, Any]:
    etf = req.entry_tf.upper()
    ttf = req.trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    portfolio_before = paper_engine.get_report()
    equity = max(float(portfolio_before["summary"]["equity"]), 100.0)

    eff_source = req.source.lower().strip()
    if eff_source == "auto":
        eff_source = "mt5" if mt5_client.is_connected else "public_spot"

    if eff_source == "mt5" and mt5_client.ensure_connected():
        resolved = mt5_client.resolve_symbol(req.symbol)
        if not resolved:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy mã {req.symbol} trên MT5.")
        tick = mt5_client.get_tick(resolved)
        entry_df = mt5_client.get_rates(resolved, etf, count=400)
        trend_df = mt5_client.get_rates(resolved, ttf, count=300)
    else:
        try:
            bundle = public_feed.get_bundle(
                symbol=req.symbol,
                entry_tf=etf,
                trend_tf=ttf,
                count=400,
                force_gold_247=(eff_source == "public_247" or req.symbol.upper() == "PAXGUSDT"),
            )
            tick = bundle["tick"]
            entry_df = bundle["entry_df"]
            trend_df = bundle["trend_df"]
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Không tải được dữ liệu cho {req.symbol}: {exc}") from exc

    if tick is None or entry_df is None or trend_df is None:
        raise HTTPException(status_code=503, detail="Chưa có đủ dữ liệu giá.")

    analysis = analyze_market(
        entry_df=entry_df,
        trend_df=trend_df,
        tick=tick,
        entry_tf=etf,
        trend_tf=ttf,
        balance=equity,
        risk_pct=req.risk_pct,
    )

    plan = analysis["trade_plan"]
    chosen_dir = req.direction.upper().strip() if req.direction else None
    if chosen_dir not in ("BUY", "SELL"):
        if plan["active"]:
            chosen_dir = plan["direction"]
        else:
            chosen_dir = "BUY" if analysis["score"] >= 0 else "SELL"

    # Build ATR plan matching chosen direction if signal was neutral or user overrode direction
    if not plan["active"] or plan["direction"] != chosen_dir:
        plan = _build_trade_plan(
            verdict="BUY" if chosen_dir == "BUY" else "SELL",
            bid=float(tick["bid"]),
            ask=float(tick["ask"]),
            atr=float(analysis["indicators"]["atr"]),
            ema20=float(analysis["indicators"]["ema20"]),
            sr=analysis["support_resistance"],
            digits=int(tick.get("digits", 2)),
            tick_meta=tick,
            balance=equity,
            risk_pct=req.risk_pct,
            cfg=DEFAULT_CONFIG,
        )

    trade = paper_engine.open_trade(
        symbol=tick["symbol"],
        direction=chosen_dir,
        entry_price=float(plan["entry"]),
        sl=float(plan["sl"]),
        tp1=float(plan["tp1"]),
        tp2=float(plan["tp2"]) if plan.get("tp2") else None,
        lots=float(plan["sizing"]["lots"]),
        score=int(analysis["score"]),
        verdict_label=str(analysis["verdict_label"]),
        entry_tf=etf,
        trend_tf=ttf,
        reason=analysis["beginner_summary"]["headline"],
        digits=int(tick.get("digits", 2)),
        tick_value=float(tick.get("tick_value", 1.0)),
        tick_size=float(tick.get("tick_size", 0.01)),
    )
    return {"trade": trade, "portfolio": paper_engine.get_report()}


@app.post("/api/paper/auto-simulate")
def api_paper_auto_simulate(req: PaperAutoRequest) -> Dict[str, Any]:
    """Scan live markets and automatically open top high-conviction paper trades."""
    etf = req.entry_tf.upper()
    ttf = req.trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    if req.category == "live_247":
        candidates = [
            s for s in public_feed.list_symbols("commodities") if s["name"] == "PAXGUSDT"
        ] + public_feed.list_symbols("crypto")
    else:
        candidates = public_feed.list_symbols(req.category)

    equity = max(float(paper_engine.get_report()["summary"]["equity"]), 100.0)

    def _eval_cand(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        sym = item["name"]
        if paper_engine.has_open_trade(sym):
            return None
        try:
            bundle = public_feed.get_bundle(
                symbol=sym,
                entry_tf=etf,
                trend_tf=ttf,
                count=350,
                force_gold_247=(sym == "PAXGUSDT"),
            )
            res = analyze_market(
                entry_df=bundle["entry_df"],
                trend_df=bundle["trend_df"],
                tick=bundle["tick"],
                entry_tf=etf,
                trend_tf=ttf,
                balance=equity,
                risk_pct=req.risk_pct,
            )
            return {"analysis": res, "tick": bundle["tick"], "market_closed": bundle["market_closed"]}
        except Exception:
            return None

    evaluated: List[Dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_eval_cand, c) for c in candidates[:10]]
        for f in as_completed(futs):
            val = f.result()
            if val is not None:
                evaluated.append(val)

    # Prefer active open markets and strongest scores (>= 30)
    actionable = [e for e in evaluated if e["analysis"]["trade_plan"]["active"]]
    actionable.sort(key=lambda e: (1 if e["market_closed"] else 0, -abs(int(e["analysis"]["score"]))))

    opened: List[Dict[str, Any]] = []
    for item in actionable[: req.max_trades]:
        res = item["analysis"]
        tick = item["tick"]
        plan = res["trade_plan"]
        tr = paper_engine.open_trade(
            symbol=tick["symbol"],
            direction=plan["direction"],
            entry_price=float(plan["entry"]),
            sl=float(plan["sl"]),
            tp1=float(plan["tp1"]),
            tp2=float(plan["tp2"]) if plan.get("tp2") else None,
            lots=float(plan["sizing"]["lots"]),
            score=int(res["score"]),
            verdict_label=str(res["verdict_label"]),
            entry_tf=etf,
            trend_tf=ttf,
            reason=res["beginner_summary"]["headline"],
            digits=int(tick.get("digits", 2)),
            tick_value=float(tick.get("tick_value", 1.0)),
            tick_size=float(tick.get("tick_size", 0.01)),
        )
        opened.append(tr)

    return {
        "opened_count": len(opened),
        "opened_trades": opened,
        "portfolio": paper_engine.sync_prices(_fetch_live_tick_for_paper),
    }


@app.post("/api/paper/close/{trade_id}")
def api_paper_close(trade_id: str) -> Dict[str, Any]:
    report_before = paper_engine.get_report()
    target = next((t for t in report_before["trades"] if t["id"] == trade_id.upper() and t["status"] == "OPEN"), None)
    if not target:
        raise HTTPException(status_code=404, detail="Không tìm thấy lệnh giả lập đang mở.")
    quote = _fetch_live_tick_for_paper(target["symbol"])
    bid = float(quote["bid"]) if quote else None
    ask = float(quote["ask"]) if quote else None
    closed = paper_engine.close_trade(trade_id, bid=bid, ask=ask)
    return {"trade": closed, "portfolio": paper_engine.get_report()}


@app.post("/api/paper/reset")
def api_paper_reset(req: PaperResetRequest) -> Dict[str, Any]:
    return {"portfolio": paper_engine.reset(initial_balance=req.initial_balance)}


@app.get("/api/ai/settings")
def api_ai_get_settings() -> Dict[str, Any]:
    return ai_settings.get_public()


@app.post("/api/ai/settings")
def api_ai_update_settings(req: AISettingsUpdateRequest) -> Dict[str, Any]:
    # Server-wide settings: on a public deployment any visitor could redirect the owner's API key.
    if os.environ.get("VERCEL"):
        raise HTTPException(status_code=403, detail="Trên bản web, API key chỉ lưu trong trình duyệt của bạn.")
    updated = ai_settings.update(
        provider=req.provider,
        api_key=req.api_key,
        model=req.model,
        base_url=req.base_url,
        clear_key=req.clear_key,
    )
    return {"ok": True, "settings": updated}


@app.post("/api/ai/analyze")
def api_ai_analyze(req: AIAnalyzeRequest) -> Dict[str, Any]:
    etf = req.entry_tf.upper()
    ttf = req.trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    eff_source = "demo" if req.demo else req.source.lower().strip()
    if eff_source == "auto":
        eff_source = "mt5" if mt5_client.is_connected else "public_spot"

    if eff_source == "demo":
        entry_df = generate_demo_candles(tf=etf, count=350, scenario=req.scenario)
        trend_df = generate_demo_candles(tf=ttf, count=300, scenario=req.scenario)
        tick = generate_demo_tick(float(entry_df.iloc[-1]["close"]))
    elif eff_source == "mt5" and mt5_client.ensure_connected():
        resolved = mt5_client.resolve_symbol(req.symbol)
        if not resolved:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy mã {req.symbol} trên MT5.")
        tick = mt5_client.get_tick(resolved)
        entry_df = mt5_client.get_rates(resolved, etf, count=350)
        trend_df = mt5_client.get_rates(resolved, ttf, count=300)
        if tick is None or entry_df is None or trend_df is None:
            raise HTTPException(status_code=503, detail="MT5 chưa có đủ dữ liệu nến.")
    else:
        try:
            bundle = public_feed.get_bundle(
                symbol=req.symbol,
                entry_tf=etf,
                trend_tf=ttf,
                count=350,
                force_gold_247=(eff_source == "public_247" or req.symbol.upper() == "PAXGUSDT"),
                exness_price_ref=req.exness_price,
            )
            entry_df = bundle["entry_df"]
            trend_df = bundle["trend_df"]
            tick = bundle["tick"]
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Không tải được dữ liệu để AI phân tích: {exc}") from exc

    analysis = analyze_market(
        entry_df=entry_df,
        trend_df=trend_df,
        tick=tick,
        entry_tf=etf,
        trend_tf=ttf,
        balance=req.balance,
        risk_pct=req.risk_pct,
    )
    override_cfg: Optional[Dict[str, Any]] = None
    if req.ai_api_key or req.ai_provider:
        override_cfg = {
            "provider": req.ai_provider or "gemini",
            "api_key": req.ai_api_key or "",
            "model": req.ai_model or "",
            "base_url": req.ai_base_url or "",
        }

    ai_result = generate_ai_analysis(
        analysis=analysis,
        settings_store=ai_settings,
        question=req.question,
        balance=req.balance,
        risk_pct=req.risk_pct,
        override_config=override_cfg,
        learning_context=req.learning_context,
    )
    return {
        "symbol": analysis["symbol"],
        "entry_tf": etf,
        "trend_tf": ttf,
        "score": analysis["score"],
        "verdict_label": analysis["verdict_label"],
        "ai": ai_result,
    }


@app.post("/api/ai/test")
def api_ai_test(req: AITestRequest) -> Dict[str, Any]:
    return test_ai_connection(
        {
            "provider": req.ai_provider,
            "api_key": req.ai_api_key,
            "model": req.ai_model or "",
            "base_url": req.ai_base_url or "",
        }
    )


@app.post("/api/ai/review-journal")
def api_ai_review_journal(req: AIJournalReviewRequest) -> Dict[str, Any]:
    override_cfg: Optional[Dict[str, Any]] = None
    if req.ai_api_key or req.ai_provider:
        override_cfg = {
            "provider": req.ai_provider or "gemini",
            "api_key": req.ai_api_key or "",
            "model": req.ai_model or "",
            "base_url": req.ai_base_url or "",
        }
    return {"ai": generate_ai_journal_review(req.journal_summary, override_config=override_cfg)}


@app.post("/api/paper/auto-plan")
def api_paper_auto_plan(req: AutoPlanRequest) -> Dict[str, Any]:
    """Stateless AI auto-scanner for browser-persisted paper trading & self-learning loop."""
    etf = req.entry_tf.upper()
    ttf = req.trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    if req.category == "live_247":
        candidates = [
            s for s in public_feed.list_symbols("commodities") if s["name"] == "PAXGUSDT"
        ] + public_feed.list_symbols("crypto")
    elif req.category == "all_stocks":
        candidates = public_feed.list_symbols("vn_stocks")[:6] + public_feed.list_symbols("stocks")[:6]
    else:
        candidates = public_feed.list_symbols(req.category)

    excluded = {s.upper().strip() for s in req.exclude_symbols}

    def _eval(item: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        sym = item["name"]
        if sym.upper() in excluded:
            return None
        try:
            bundle = public_feed.get_bundle(
                symbol=sym,
                entry_tf=etf,
                trend_tf=ttf,
                count=360,
                force_gold_247=(sym == "PAXGUSDT"),
            )
            res = analyze_market(
                entry_df=bundle["entry_df"],
                trend_df=bundle["trend_df"],
                tick=bundle["tick"],
                entry_tf=etf,
                trend_tf=ttf,
                balance=req.balance,
                risk_pct=req.risk_pct,
            )
            return {
                "analysis": res,
                "tick": bundle["tick"],
                "market_closed": bundle["market_closed"],
                "short": item.get("short", sym),
                "category": item.get("category", req.category),
            }
        except Exception:
            return None

    evaluated: List[Dict[str, Any]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(_eval, c) for c in candidates[:12]]
        for f in as_completed(futs):
            val = f.result()
            if val is not None:
                evaluated.append(val)

    qualified: List[Dict[str, Any]] = []
    for item in evaluated:
        res = item["analysis"]
        score_abs = abs(int(res["score"]))
        if score_abs < req.min_score:
            continue
        if req.require_mtf_aligned and not res["mtf_aligned"]:
            continue
        plan = res["trade_plan"]
        if not plan.get("active"):
            continue
        qualified.append(item)

    qualified.sort(
        key=lambda e: (
            1 if e["market_closed"] else 0,
            0 if e["analysis"]["mtf_aligned"] else 1,
            -abs(int(e["analysis"]["score"])),
        )
    )

    plans: List[Dict[str, Any]] = []
    for item in qualified[: req.max_trades]:
        res = item["analysis"]
        tick = item["tick"]
        plan = res["trade_plan"]
        plans.append(
            {
                "symbol": tick["symbol"],
                "short": item["short"],
                "category": item["category"],
                "direction": plan["direction"],
                "entry": float(plan["entry"]),
                "sl": float(plan["sl"]),
                "tp1": float(plan["tp1"]),
                "tp2": float(plan["tp2"]) if plan.get("tp2") else None,
                "digits": int(tick.get("digits", 2)),
                "score": int(res["score"]),
                "verdict_label": str(res["verdict_label"]),
                "mtf_aligned": bool(res["mtf_aligned"]),
                "counter_trend": bool(res["counter_trend"]),
                "rsi": float(res["indicators"]["rsi"]),
                "htf_bias": str(res["htf"]["bias"]),
                "entry_tf": etf,
                "trend_tf": ttf,
                "headline": res["beginner_summary"]["headline"],
            }
        )

    return {
        "scanned_count": len(evaluated),
        "qualified_count": len(qualified),
        "plans": plans,
    }


@app.post("/api/ai/train-symbol")
def api_ai_train_symbol(req: TrainSymbolRequest) -> Dict[str, Any]:
    """Per-symbol Walk-Forward AI Self-Training (70% Train -> 30% Unseen Blind Test)."""
    etf = req.entry_tf.upper()
    ttf = req.trend_tf.upper()
    if etf not in TIMEFRAME_MINUTES or ttf not in TIMEFRAME_MINUTES:
        raise HTTPException(status_code=400, detail="Khung thời gian không hợp lệ.")

    if req.demo:
        entry_df = generate_demo_candles(tf=etf, count=700, scenario=req.scenario)
        trend_df = generate_demo_candles(tf=ttf, count=450, scenario=req.scenario)
        tick = generate_demo_tick(float(entry_df.iloc[-1]["close"]))
        tick["symbol"] = req.symbol.upper().strip() or "DEMO"
    else:
        try:
            bundle = public_feed.get_bundle(
                symbol=req.symbol,
                entry_tf=etf,
                trend_tf=ttf,
                count=1000,
                force_gold_247=(req.symbol.upper().strip() == "PAXGUSDT"),
            )
            entry_df = bundle["entry_df"]
            trend_df = bundle["trend_df"]
            tick = bundle["tick"]
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Không tải được lịch sử nến để huấn luyện AI cho {req.symbol}: {exc}",
            ) from exc

    try:
        return train_symbol_ai_model(
            entry_df=entry_df,
            trend_df=trend_df,
            tick=tick,
            entry_tf=etf,
            trend_tf=ttf,
            direction_pref=req.direction_pref,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
