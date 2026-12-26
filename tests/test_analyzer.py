from __future__ import annotations

import datetime as dt
import os

from fastapi.testclient import TestClient

from app.alerts import AlertManager
from app.analyzer import analyze_market, calculate_lot_size, get_trading_session
from app.backtester import run_backtest
from app.demo_data import generate_demo_candles, generate_demo_tick
from app.indicators import compute_indicators, detect_support_resistance
from app.main import app
from app.paper_trader import PaperTradingEngine
from app.public_feed import resolve_public_spec


def test_compute_indicators_columns_and_ranges():
    df = generate_demo_candles("M15", count=260, scenario="uptrend")
    ind = compute_indicators(df)
    for col in ("ema20", "ema50", "ema200", "rsi", "macd", "macd_signal", "macd_hist", "atr"):
        assert col in ind.columns
        assert ind[col].isna().sum() == 0
    assert 0.0 <= float(ind["rsi"].iloc[-2]) <= 100.0
    assert float(ind["atr"].iloc[-2]) > 0.0


def test_support_resistance_partitions_around_price():
    df = generate_demo_candles("M15", count=260, scenario="range")
    ind = compute_indicators(df)
    price = float(ind["close"].iloc[-1])
    atr = float(ind["atr"].iloc[-2])
    sr = detect_support_resistance(ind, current_price=price, atr=atr)
    for sup in sr["supports"]:
        assert sup["price"] < price
    for res in sr["resistances"]:
        assert res["price"] > price


def test_analyze_market_uptrend_vs_downtrend_and_sl_tp_geometry():
    # Use London-NY overlap UTC hour (13:00 UTC) so Rollover damping doesn't apply
    active_utc = dt.datetime(2026, 6, 10, 13, 30, tzinfo=dt.timezone.utc)

    up_m15 = generate_demo_candles("M15", count=300, scenario="uptrend")
    up_h1 = generate_demo_candles("H1", count=300, scenario="uptrend")
    up_tick = generate_demo_tick(float(up_m15["close"].iloc[-1]))
    res_up = analyze_market(up_m15, up_h1, up_tick, utc_now=active_utc)

    assert res_up["score"] > 0
    assert res_up["htf"]["bias"] == "BULLISH"
    assert res_up["verdict"] in ("BUY", "STRONG_BUY")
    plan_up = res_up["trade_plan"]
    assert plan_up["active"] is True
    assert plan_up["sl"] < plan_up["entry"] < plan_up["tp1"] < plan_up["tp2"]

    dn_m15 = generate_demo_candles("M15", count=300, scenario="downtrend")
    dn_h1 = generate_demo_candles("H1", count=300, scenario="downtrend")
    dn_tick = generate_demo_tick(float(dn_m15["close"].iloc[-1]))
    res_dn = analyze_market(dn_m15, dn_h1, dn_tick, utc_now=active_utc)

    assert res_dn["score"] < 0
    assert res_dn["htf"]["bias"] == "BEARISH"
    assert res_dn["verdict"] in ("SELL", "STRONG_SELL")
    plan_dn = res_dn["trade_plan"]
    assert plan_dn["active"] is True
    assert plan_dn["sl"] > plan_dn["entry"] > plan_dn["tp1"] > plan_dn["tp2"]


def test_counter_trend_warning():
    active_utc = dt.datetime(2026, 6, 10, 13, 30, tzinfo=dt.timezone.utc)
    m15_down = generate_demo_candles("M15", count=300, scenario="downtrend")
    h1_up = generate_demo_candles("H1", count=300, scenario="uptrend")
    tick = generate_demo_tick(float(m15_down["close"].iloc[-1]))
    res = analyze_market(m15_down, h1_up, tick, utc_now=active_utc)
    assert res["counter_trend"] is True
    assert any(r["type"] == "warning" for r in res["reasons"])


def test_lot_sizing_calculation():
    # Balance $1000, Risk 1% = $10. Distance $5 on XAUUSD ($1 per 0.01 move per 1 lot -> $500/lot) => 0.02 lot
    sizing = calculate_lot_size(balance=1000.0, risk_pct=1.0, risk_price_distance=5.0)
    assert sizing["lots"] == 0.02
    assert sizing["actual_risk_usd"] == 10.0
    assert sizing["below_min_lot"] is False


def test_session_classification():
    overlap = get_trading_session(dt.datetime(2026, 6, 10, 14, 0, tzinfo=dt.timezone.utc))
    rollover = get_trading_session(dt.datetime(2026, 6, 10, 22, 0, tzinfo=dt.timezone.utc))
    assert overlap["code"] == "OVERLAP"
    assert rollover["code"] == "ROLLOVER"


def test_alert_manager_deduplication(tmp_path):
    store = os.path.join(tmp_path, "alerts.json")
    mgr = AlertManager(store_path=store)
    sample = {
        "symbol": "XAUUSDm",
        "entry_tf": "M15",
        "trend_tf": "H1",
        "last_closed_bar_time": 1700000000,
        "verdict": "BUY",
        "verdict_label": "ƯU TIÊN MUA",
        "score": 45,
        "trade_plan": {"entry": 2700.0, "sl": 2694.0, "tp1": 2709.0, "tp2": 2715.0, "note": "ok"},
        "reasons": [{"type": "bullish", "text": "H1 Tăng"}],
    }
    first = mgr.evaluate(sample, is_demo=False)
    dup = mgr.evaluate(sample, is_demo=False)
    assert first is not None
    assert dup is None
    assert len(mgr.list_alerts()) == 1


def test_public_symbol_resolution():
    assert resolve_public_spec("XAUUSDm")["name"] == "XAUUSD"
    assert resolve_public_spec("XAUUSD", force_gold_247=True)["name"] == "PAXGUSDT"
    assert resolve_public_spec("XAGUSD")["yahoo"] == "SI=F"
    assert resolve_public_spec("BTCUSDm")["binance"] == "BTCUSDT"
    assert resolve_public_spec("EURUSDm")["yahoo"] == "EURUSD=X"
    assert resolve_public_spec("NVDA")["yahoo"] == "NVDA"
    # Dynamic custom tickers
    assert resolve_public_spec("SUIUSDT")["binance"] == "SUIUSDT"
    assert resolve_public_spec("FPT.VN")["yahoo"] == "FPT.VN"


def test_fx_scale_sl_tp_never_negative():
    # Verify low-priced Forex pair (EURUSD ~ 1.05) produces valid 5-digit SL/TP
    active_utc = dt.datetime(2026, 6, 10, 13, 30, tzinfo=dt.timezone.utc)
    df_m15 = generate_demo_candles("M15", count=300, scenario="uptrend", base_price=2660.0)
    # Rescale synthetic gold-sized noise down to FX scale (~0.001)
    for col in ("open", "high", "low", "close"):
        df_m15[col] = 1.0500 + (df_m15[col] - 2660.0) * 0.0001
    df_h1 = df_m15.copy()
    tick = {
        "symbol": "EURUSD",
        "bid": round(float(df_m15["close"].iloc[-1]), 5),
        "ask": round(float(df_m15["close"].iloc[-1]) + 0.00012, 5),
        "spread_points": 12,
        "spread_price": 0.00012,
        "digits": 5,
        "point": 0.00001,
        "time": int(df_m15["time"].iloc[-1]),
        "contract_size": 100000.0,
        "tick_value": 1.0,
        "tick_size": 0.00001,
        "volume_min": 0.01,
        "volume_max": 200.0,
        "volume_step": 0.01,
    }
    res = analyze_market(df_m15, df_h1, tick, utc_now=active_utc)
    assert "beginner_summary" in res
    assert len(res["beginner_summary"]["steps"]) == 4
    assert res["chart_meta"]["bars_count"] >= 250
    plan = res["trade_plan"]
    if plan["active"]:
        assert plan["sl"] > 0.9
        assert plan["sl"] < plan["entry"] < plan["tp1"] < plan["tp2"]


def test_causal_backtester_and_paper_engine(tmp_path):
    # Test causal backtester on synthetic demo candles
    m15 = generate_demo_candles("M15", count=500, scenario="uptrend")
    h1 = generate_demo_candles("H1", count=400, scenario="uptrend")
    tick = generate_demo_tick(float(m15["close"].iloc[-1]))
    bt = run_backtest(m15, h1, tick, entry_tf="M15", trend_tf="H1", initial_balance=1000.0, risk_pct=1.0)
    assert "summary" in bt
    assert "auto_analysis" in bt
    assert len(bt["equity_curve"]) >= 1
    assert bt["summary"]["total_trades"] >= 1

    # Test PaperTradingEngine TP & SL auto-trigger
    store = os.path.join(tmp_path, "paper.json")
    eng = PaperTradingEngine(store_path=store, default_balance=10000.0)
    tr = eng.open_trade(
        symbol="XAUUSD",
        direction="BUY",
        entry_price=3600.0,
        sl=3595.0,
        tp1=3607.5,
        tp2=3612.5,
        lots=0.20,
        score=60,
        verdict_label="MUA MẠNH",
    )
    assert tr["status"] == "OPEN"

    # Simulate price hitting TP1 -> WIN
    rep = eng.sync_prices(lambda _s: {"bid": 3608.0, "ask": 3608.2})
    assert rep["summary"]["wins"] == 1
    assert rep["summary"]["realized_pnl"] > 0
    assert rep["trades"][0]["status"] == "WIN"

    # Simulate SELL hitting SL -> LOSS
    eng.open_trade(
        symbol="BTCUSD",
        direction="SELL",
        entry_price=95000.0,
        sl=95500.0,
        tp1=94250.0,
        tp2=93750.0,
        lots=0.10,
        score=-50,
        verdict_label="ƯU TIÊN BÁN",
        tick_value=0.01,
        tick_size=0.01,
    )
    rep2 = eng.sync_prices(lambda _s: {"bid": 95550.0, "ask": 95600.0})
    assert rep2["summary"]["losses"] == 1
    assert rep2["summary"]["win_rate"] == 50.0


def test_fastapi_endpoints():
    client = TestClient(app)

    r_home = client.get("/")
    assert r_home.status_code == 200
    assert r_home.json()["status"] == "ok"
    assert "StockSense" in r_home.json()["service"]

    r_bt = client.get("/api/backtest?demo=true&scenario=uptrend&entry_tf=M15&trend_tf=H1")
    assert r_bt.status_code == 200
    assert "summary" in r_bt.json()

    r_pp = client.get("/api/paper/portfolio?sync=false")
    assert r_pp.status_code == 200
    assert "summary" in r_pp.json()

    r_ai_cfg = client.get("/api/ai/settings")
    assert r_ai_cfg.status_code == 200
    assert "providers" in r_ai_cfg.json()

    r_ai_run = client.post(
        "/api/ai/analyze",
        json={
            "symbol": "XAUUSD",
            "entry_tf": "M15",
            "trend_tf": "H1",
            "demo": True,
            "scenario": "uptrend",
            "question": "Lúc này vào lệnh mua có an toàn không?",
        },
    )
    assert r_ai_run.status_code == 200
    ai_body = r_ai_run.json()["ai"]
    assert len(ai_body["markdown"]) > 100

    r_status = client.get("/api/status")
    assert r_status.status_code == 200
    assert r_status.json()["mt5"]["read_only"] is True
    assert r_status.json()["public_feed_available"] is True

    r_sym = client.get("/api/symbols")
    assert r_sym.status_code == 200
    sym_data = r_sym.json()
    assert len(sym_data["categories"]) == 6
    assert any(c["id"] == "vn_stocks" for c in sym_data["categories"])
    assert len(sym_data["symbols"]) >= 30

    r_demo = client.get("/api/analysis?demo=true&scenario=uptrend&entry_tf=M15&trend_tf=H1")
    assert r_demo.status_code == 200
    payload = r_demo.json()
    assert payload["is_demo"] is True
    assert payload["analysis"]["entry_tf"] == "M15"
    assert payload["analysis"]["trend_tf"] == "H1"
    assert "beginner_summary" in payload["analysis"]
    assert "chart_meta" in payload["analysis"]
    assert "trendlines" in payload["analysis"]["chart"]

    r_train = client.post(
        "/api/ai/train-symbol",
        json={"symbol": "FPT.VN", "entry_tf": "M15", "trend_tf": "H1", "demo": True, "scenario": "uptrend"},
    )
    assert r_train.status_code == 200
    tr_body = r_train.json()
    assert tr_body["symbol"] == "FPT.VN"
    assert "learned_rules" in tr_body
    assert "test_metrics" in tr_body
    assert len(tr_body["top_candidates"]) >= 1
    assert "markers" in payload["analysis"]["chart"]
    assert "ema_explain" in payload["analysis"]["chart"]
    assert len(payload["analysis"]["chart"]["candles"]) > 200

    r_tick = client.get("/api/tick?source=demo")
    assert r_tick.status_code == 200
    assert r_tick.json()["bid"] > 0

    r_del = client.delete("/api/alerts")
    assert r_del.status_code == 200
    assert r_del.json()["alerts"] == []
