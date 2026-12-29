"""Live-price behaviour of the Yahoo feed, checked offline with simulated replies."""
from __future__ import annotations

import datetime as dt

import httpx
import pytest
from fastapi.testclient import TestClient

import app.main as main
import app.public_feed as pf

# Tue 2026-12-29 14:37:12 UTC = 09:37:12 New York = 21:37:12 Vietnam
OPEN_TS = int(dt.datetime(2026, 12, 29, 14, 30, tzinfo=dt.timezone.utc).timestamp())
NOW = OPEN_TS + 432


def _meta(price=101.5, traded_at=NOW, **extra):
    return {
        "regularMarketPrice": price,
        "regularMarketTime": traded_at,
        "regularMarketChangePercent": 1.234,
        "hasPrePostMarketData": True,
        "fulldayPrice": price + 1,
        "currentTradingPeriod": {
            "pre": {"start": OPEN_TS - 19800, "end": OPEN_TS},
            "regular": {"start": OPEN_TS, "end": OPEN_TS + 23400},
            "post": {"start": OPEN_TS + 23400, "end": OPEN_TS + 37800},
        },
        **extra,
    }


def _feed(monkeypatch, meta, now=NOW, fail_hosts=()):
    """Feed whose HTTP layer returns 400 bars, the last one still forming, plus a live-trade point."""
    clock = {"now": now}
    monkeypatch.setattr(pf.time, "time", lambda: clock["now"])
    state = {"meta": meta, "fail": set(fail_hosts)}

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.host in state["fail"]:
            return httpx.Response(429)
        step = {"5m": 300, "15m": 900, "30m": 1800, "60m": 3600, "1d": 86400}[req.url.params["interval"]]
        ts = [OPEN_TS - step * i for i in range(399, -1, -1)] + [state["meta"]["regularMarketTime"]]
        close = [100.0] * 400 + [state["meta"]["regularMarketPrice"]]
        quote = {
            "open": close,
            "high": [100.5] * 400 + close[-1:],
            "low": [99.5] * 400 + close[-1:],
            "close": close,
            "volume": [10] * 400 + [0],
        }
        body = {"meta": state["meta"], "timestamp": ts, "indicators": {"quote": [quote]}}
        return httpx.Response(200, json={"chart": {"result": [body]}})

    feed = pf.PublicMarketFeed()
    feed._tls.http = httpx.Client(transport=httpx.MockTransport(handler))
    return feed, state, clock


def test_tick_follows_latest_trade(monkeypatch):
    feed, state, clock = _feed(monkeypatch, _meta())
    tick = feed.get_live_tick("NVDA")
    assert (tick["bid"], tick["time"], tick["market_state"]) == (101.5, NOW, "REGULAR")
    assert tick["ext_price"] is None and tick["change_pct"] == 1.23

    clock["now"] += 5
    state["meta"] = _meta(price=102.25, traded_at=clock["now"])
    assert feed.get_live_tick("NVDA")["bid"] == 102.25


def test_tick_does_not_truncate_chart_history(monkeypatch):
    feed, state, _ = _feed(monkeypatch, _meta(), fail_hosts=())
    feed._fetch_yahoo_candles("NVDA", "M15", count=10)
    assert len(feed.get_bundle("NVDA", "M15", "H1")["entry_df"]) == 400


@pytest.mark.parametrize("tf,trend", [("M5", "M15"), ("M15", "H1"), ("H1", "H4"), ("H4", "D1")])
def test_us_stock_is_open_on_every_timeframe(monkeypatch, tf, trend):
    now = OPEN_TS + 3 * 3600  # a 4h bar started more than 2 hours ago
    feed, _, _ = _feed(monkeypatch, _meta(traded_at=now), now=now)
    bundle = feed.get_bundle("NVDA", tf, trend)
    assert bundle["market_closed"] is False
    assert bundle["tick"]["bid"] == 101.5


def test_forming_bar_absorbs_live_trade(monkeypatch):
    feed, _, _ = _feed(monkeypatch, _meta())
    last = feed._fetch_yahoo_candles("NVDA", "M15").iloc[-1]
    assert (last["time"], last["close"], last["high"], last["low"]) == (OPEN_TS, 101.5, 101.5, 99.5)


@pytest.mark.parametrize(
    "offset,expected", [(-3600, "PRE"), (600, "REGULAR"), (24000, "POST"), (50000, "CLOSED")]
)
def test_market_state(monkeypatch, offset, expected):
    now = OPEN_TS + offset
    traded = now if expected == "REGULAR" else OPEN_TS - 63000
    feed, _, _ = _feed(monkeypatch, _meta(traded_at=traded), now=now)
    tick = feed.get_live_tick("NVDA")
    assert tick["market_state"] == expected
    assert tick["ext_price"] == (None if expected == "REGULAR" else 102.5)


def test_delayed_futures_are_labelled(monkeypatch):
    feed, _, _ = _feed(monkeypatch, _meta(traded_at=OPEN_TS + 3000), now=OPEN_TS + 3600)
    assert feed.get_live_tick("US500")["delay_min"] == 10


def test_second_host_and_last_quote_cover_rate_limits(monkeypatch):
    feed, state, clock = _feed(monkeypatch, _meta(), fail_hosts={"query1.finance.yahoo.com"})
    assert feed.get_live_tick("NVDA")["bid"] == 101.5
    state["fail"].add("query2.finance.yahoo.com")
    clock["now"] += 30
    tick = feed.get_live_tick("NVDA")
    assert (tick["bid"], tick["time"]) == (101.5, NOW)  # keeps its true timestamp


def test_vietnam_market_hours():
    def at(day, hour, minute):
        return int(dt.datetime(2026, 12, day, hour, minute, tzinfo=dt.timezone(dt.timedelta(hours=7))).timestamp())

    assert pf._vn_market_state(at(29, 9, 0), at(29, 14, 0)) == "REGULAR"
    assert pf._vn_market_state(at(29, 11, 0), at(29, 12, 0)) == "BREAK"
    assert pf._vn_market_state(at(29, 14, 0), at(29, 16, 0)) == "CLOSED"
    assert pf._vn_market_state(at(28, 14, 0), at(29, 10, 0)) == "CLOSED"  # holiday: no bar today
    assert pf._vn_market_state(at(25, 14, 0), at(27, 10, 0)) == "CLOSED"  # Sunday


def test_endpoints_share_responses_and_protect_settings(monkeypatch):
    feed, _, _ = _feed(monkeypatch, _meta())
    client = TestClient(main.app)
    # The endpoint runs in a worker thread, so share the simulated client explicitly
    http = feed._tls.http
    monkeypatch.setattr(pf.PublicMarketFeed, "_http", property(lambda self: http))
    monkeypatch.setattr(main, "public_feed", feed)

    res = client.get("/api/tick?symbol=NVDA&source=public_spot")
    assert res.json()["bid"] == 101.5
    assert "s-maxage=2" in res.headers["cache-control"]
    assert client.get("/api/quotes?symbols=NVDA,AAPL").json()["quotes"]["AAPL"]["bid"] == 101.5
    ana = client.get("/api/analysis?symbol=NVDA&entry_tf=M15&trend_tf=H1&source=public_spot")
    assert ana.status_code == 200 and ana.json()["market_closed"] is False

    monkeypatch.setenv("VERCEL", "1")
    assert client.post("/api/ai/settings", json={"provider": "gemini"}).status_code == 403


def test_next_open_is_reported_while_closed(monkeypatch):
    feed, _, _ = _feed(monkeypatch, _meta(traded_at=OPEN_TS - 63000), now=OPEN_TS - 3600)
    assert feed.get_live_tick("NVDA")["next_open"] == OPEN_TS

    tz = dt.timezone(dt.timedelta(hours=7))
    at = lambda day, h, m=0: int(dt.datetime(2026, 12, day, h, m, tzinfo=tz).timestamp())
    assert pf._vn_next_open("REGULAR", at(29, 10)) is None
    assert pf._vn_next_open("BREAK", at(29, 12)) == at(29, 13)
    assert pf._vn_next_open("CLOSED", at(29, 8)) == at(29, 9)
    assert pf._vn_next_open("CLOSED", at(25, 16)) == at(28, 9)  # Friday evening -> Monday
