from __future__ import annotations

import datetime as dt
import json
import os
import threading
from typing import Any, Dict, List, Optional

import httpx

PROVIDER_DEFAULTS: Dict[str, Dict[str, str]] = {
    "gemini": {
        "label": "Google Gemini (Có gói miễn phí tại aistudio.google.com)",
        "model": "gemini-2.5-flash",
        "base_url": "https://generativelanguage.googleapis.com/v1beta",
    },
    "claude": {
        "label": "Anthropic Claude (Claude Sonnet 4 / 3.7)",
        "model": "claude-sonnet-4-20250514",
        "base_url": "https://api.anthropic.com/v1",
    },
    "openai": {
        "label": "OpenAI (ChatGPT API)",
        "model": "gpt-4o-mini",
        "base_url": "https://api.openai.com/v1",
    },
    "groq": {
        "label": "Groq (Siêu nhanh, có gói miễn phí)",
        "model": "llama-3.3-70b-versatile",
        "base_url": "https://api.groq.com/openai/v1",
    },
    "deepseek": {
        "label": "DeepSeek API",
        "model": "deepseek-chat",
        "base_url": "https://api.deepseek.com/v1",
    },
    "ollama": {
        "label": "Ollama (AI chạy Offline 100% trên máy tính)",
        "model": "qwen2.5:7b",
        "base_url": "http://127.0.0.1:11434/v1",
    },
    "custom": {
        "label": "OpenAI-Compatible tùy chỉnh (OpenRouter / khác)",
        "model": "openai/gpt-4o-mini",
        "base_url": "https://openrouter.ai/api/v1",
    },
}

SYSTEM_PROMPT_VI = """Bạn là một Chuyên gia Phân tích Kỹ thuật & Quản trị Rủi ro chứng khoán & tài chính (chuyên Cổ phiếu Việt Nam, Cổ phiếu Mỹ, Chỉ số, Vàng XAUUSD, Forex, Crypto), chuyên hướng dẫn cho NGƯỜI MỚI bằng tiếng Việt rõ ràng, khách quan, dễ hiểu.

Quy tắc bắt buộc:
1. Chỉ dựa trên DỮ LIỆU THỰC TẾ được cung cấp (nến OHLC, EMA 20/50/200, RSI, MACD, ATR, Hỗ trợ/Kháng cự, điểm số đa khung, kế hoạch SL/TP, và lịch sử tự học từ sổ lệnh giả lập nếu có). Tuyệt đối không bịa số liệu.
2. Không cam kết lợi nhuận 100%, luôn nhấn mạnh cắt lỗ (Stop Loss) và quản trị vốn (1–2% rủi ro/lệnh).
3. Nếu tín hiệu đang ngược xu hướng khung lớn hoặc đi ngang (điểm từ -29 đến +29) hoặc RSI quá mua/quá bán cực đoan, phải thẳng thắn khuyên đứng ngoài hoặc chờ nhịp hồi.
4. Nếu có dữ liệu "Kinh nghiệm tự học từ các lệnh giả lập trước đó", hãy chủ động rút kinh nghiệm và điều chỉnh mức độ thận trọng cho phù hợp.
5. Trình bày gọn gàng theo cấu trúc rõ ràng, dùng gạch đầu dòng ngắn, giải thích thuật ngữ dễ hiểu cho người mới."""


class AISettingsStore:
    """Stores user's local AI provider config (never bundled in shared releases)."""

    def __init__(self, store_path: str) -> None:
        self._lock = threading.RLock()
        self._path = store_path
        self._settings: Dict[str, Any] = {
            "provider": "gemini",
            "api_key": "",
            "model": PROVIDER_DEFAULTS["gemini"]["model"],
            "base_url": PROVIDER_DEFAULTS["gemini"]["base_url"],
        }
        self._load()

    def _load(self) -> None:
        if not os.path.isfile(self._path):
            return
        try:
            with open(self._path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if isinstance(data, dict):
                self._settings.update(data)
        except (OSError, json.JSONDecodeError):
            pass

    def _save(self) -> None:
        parent = os.path.dirname(self._path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        try:
            with open(self._path, "w", encoding="utf-8") as fh:
                json.dump(self._settings, fh, ensure_ascii=False, indent=2)
        except OSError:
            pass

    def get_raw(self) -> Dict[str, Any]:
        with self._lock:
            out = dict(self._settings)
        # Allow env override if user set GEMINI_API_KEY / OPENAI_API_KEY externally
        if not out.get("api_key"):
            if out.get("provider") == "gemini" and os.environ.get("GEMINI_API_KEY"):
                out["api_key"] = os.environ["GEMINI_API_KEY"]
            elif out.get("provider") == "openai" and os.environ.get("OPENAI_API_KEY"):
                out["api_key"] = os.environ["OPENAI_API_KEY"]
        return out

    def get_public(self) -> Dict[str, Any]:
        raw = self.get_raw()
        key = str(raw.get("api_key") or "")
        masked = (key[:4] + "••••" + key[-4:]) if len(key) >= 10 else ("••••" if key else "")
        provider = str(raw.get("provider", "gemini"))
        llm_ready = bool(key) or provider == "ollama"
        return {
            "provider": provider,
            "model": raw.get("model") or PROVIDER_DEFAULTS.get(provider, {}).get("model", ""),
            "base_url": raw.get("base_url") or PROVIDER_DEFAULTS.get(provider, {}).get("base_url", ""),
            "has_api_key": bool(key),
            "api_key_masked": masked,
            "llm_ready": llm_ready,
            "providers": PROVIDER_DEFAULTS,
        }

    def update(
        self,
        provider: str,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        base_url: Optional[str] = None,
        clear_key: bool = False,
    ) -> Dict[str, Any]:
        prov = provider.lower().strip()
        if prov not in PROVIDER_DEFAULTS:
            prov = "gemini"
        defaults = PROVIDER_DEFAULTS[prov]

        with self._lock:
            self._settings["provider"] = prov
            if clear_key:
                self._settings["api_key"] = ""
            elif api_key is not None and api_key.strip() != "":
                self._settings["api_key"] = api_key.strip()
            self._settings["model"] = (model or "").strip() or defaults["model"]
            self._settings["base_url"] = (base_url or "").strip() or defaults["base_url"]
            self._save()
        return self.get_public()


def _format_market_context(
    analysis: Dict[str, Any],
    balance: float = 1000.0,
    risk_pct: float = 1.0,
    backtest_summary: Optional[Dict[str, Any]] = None,
) -> str:
    """Build a compact, information-dense snapshot of live candles and indicators for the LLM."""
    tick = analysis["tick"]
    d = int(tick.get("digits", 2))
    ind = analysis["indicators"]
    htf = analysis["htf"]
    sr = analysis["support_resistance"]
    plan = analysis["trade_plan"]

    sup_str = ", ".join(f"{s['price']:.{d}f} ({s['touches']} chạm, cách {s['distance_atr']} ATR)" for s in sr.get("supports", [])) or "Chưa rõ"
    res_str = ", ".join(f"{r['price']:.{d}f} ({r['touches']} chạm, cách {r['distance_atr']} ATR)" for r in sr.get("resistances", [])) or "Chưa rõ"

    # Compact recent 14 candles on Entry TF so AI sees actual price action structure
    candles = analysis.get("chart", {}).get("candles", [])[-14:]
    candle_lines = []
    for c in candles:
        t_vn = (dt.datetime.fromtimestamp(int(c["time"]), dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%d/%m %H:%M")
        body = c["close"] - c["open"]
        tag = "TĂNG" if body > 0 else "GIẢM" if body < 0 else "DOJI"
        candle_lines.append(
            f"  {t_vn}: O={c['open']:.{d}f} H={c['high']:.{d}f} L={c['low']:.{d}f} C={c['close']:.{d}f} ({tag})"
        )

    plan_txt = (
        f"Hướng {plan['direction']} | Entry={plan['entry']:.{d}f} | SL={plan['sl']:.{d}f} (rủi ro {plan['risk_distance']:.{d}f}) | "
        f"TP1={plan['tp1']:.{d}f} (1:{plan['rr1']}) | TP2={plan['tp2']:.{d}f} (1:{plan['rr2']}) | Lot gợi ý={plan['sizing']['lots']} (vốn ${balance:.0f}, rủi ro {risk_pct}%)"
        if plan.get("active")
        else f"ĐỨNG NGOÀI / CHỜ | Canh mua quanh {plan.get('watch_buy')} | Canh bán quanh {plan.get('watch_sell')} | ATR 1.5x={plan.get('risk_distance')}"
    )

    bt_txt = ""
    if backtest_summary:
        bt_txt = (
            f"\n- Backtest gần đây trên mã này: {backtest_summary.get('closed_trades', 0)} lệnh đóng, "
            f"Win Rate={backtest_summary.get('win_rate', 0)}%, PnL={backtest_summary.get('net_pnl', 0):+.2f}$, "
            f"Profit Factor={backtest_summary.get('profit_factor', 0)}"
        )

    reasons_txt = "; ".join(r["text"] for r in analysis.get("reasons", []))

    return (
        f"DỮ LIỆU THỊ TRƯỜNG THỜI GIAN THỰC:\n"
        f"- Mã: {analysis['symbol']} | Khung phân tích: {analysis['entry_tf']} (vào lệnh) + {analysis['trend_tf']} (xu hướng chính)\n"
        f"- Giá hiện tại: Bid={tick['bid']:.{d}f} | Ask={tick['ask']:.{d}f} | Spread={tick['spread_points']} pts\n"
        f"- Phiên giao dịch: {analysis['session']['name']} ({analysis['session']['vn_time']} giờ VN)\n"
        f"- Kết luận thuật toán định lượng: {analysis['verdict_label']} ({analysis['score']:+d}/100) | "
        f"Đồng pha={analysis['mtf_aligned']} | Ngược xu hướng={analysis['counter_trend']}\n"
        f"- Khung lớn {analysis['trend_tf']}: Bias={htf['bias_label']} ({htf['score']:+d}/35) | "
        f"EMA20={htf['ema20']:.{d}f}, EMA50={htf['ema50']:.{d}f}, EMA200={htf['ema200']:.{d}f} | RSI={htf['rsi']} | MACD={htf['macd']} (Hist={htf['macd_hist']})\n"
        f"- Khung vào lệnh {analysis['entry_tf']}: EMA20={ind['ema20']:.{d}f}, EMA50={ind['ema50']:.{d}f}, EMA200={ind['ema200']:.{d}f} | "
        f"Cách EMA20={ind['dist_ema20_atr']:+.2f} ATR | RSI(14)={ind['rsi']} | MACD={ind['macd']} / Sig={ind['macd_signal']} / Hist={ind['macd_hist']} | ATR(14)={ind['atr']:.{d}f}\n"
        f"- Hỗ trợ gần nhất: {sup_str}\n"
        f"- Kháng cự gần nhất: {res_str}\n"
        f"- Kế hoạch ATR tham khảo: {plan_txt}\n"
        f"- Các yếu tố đang ghi nhận: {reasons_txt}{bt_txt}\n"
        f"- 14 cây nến {analysis['entry_tf']} gần nhất:\n" + "\n".join(candle_lines)
    )


def _builtin_quant_ai_report(
    analysis: Dict[str, Any],
    question: Optional[str] = None,
    balance: float = 1000.0,
    risk_pct: float = 1.0,
) -> Dict[str, Any]:
    """
    Zero-API-key structured quantitative AI analyst.
    Inspects recent candle structure, multi-timeframe confluence, volatility, and S/R geometry
    so the AI panel is immediately useful out of the box even before an LLM key is added.
    """
    tick = analysis["tick"]
    d = int(tick.get("digits", 2))
    ind = analysis["indicators"]
    htf = analysis["htf"]
    sr = analysis["support_resistance"]
    plan = analysis["trade_plan"]
    candles = analysis.get("chart", {}).get("candles", [])

    # Inspect last 8 closed candles structure (higher highs / lower lows / bull-bear count)
    recent = candles[-9:-1] if len(candles) >= 10 else candles
    bull_cnt = sum(1 for c in recent if c["close"] > c["open"])
    bear_cnt = sum(1 for c in recent if c["close"] < c["open"])
    recent_high = max((c["high"] for c in recent), default=tick["ask"])
    recent_low = min((c["low"] for c in recent), default=tick["bid"])
    mid = (float(tick["bid"]) + float(tick["ask"])) / 2.0
    pos_in_range = ((mid - recent_low) / max(recent_high - recent_low, 1e-9)) * 100.0

    supports = sr.get("supports", [])
    resistances = sr.get("resistances", [])
    sup1 = supports[0]["price"] if supports else round(recent_low, d)
    res1 = resistances[0]["price"] if resistances else round(recent_high, d)

    score = int(analysis["score"])
    verdict = analysis["verdict"]
    risk_usd = round(balance * (risk_pct / 100.0), 2)

    lines: List[str] = []

    if question and question.strip():
        q_low = question.lower()
        lines.append(f"**Trả lời nhanh câu hỏi:** *\"{question.strip()}\"*")
        if any(k in q_low for k in ("mua", "buy", "an toàn", "vào lệnh")):
            if score >= 55:
                lines.append(
                    f"- **Đánh giá vào lệnh MUA trên {analysis['symbol']}:** Đang có độ đồng thuận **MẠNH (+{score}đ)** — cả khung {analysis['trend_tf']} ({htf['bias_label']}) và {analysis['entry_tf']} đều ủng hộ chiều tăng. "
                    f"Để an toàn hơn, ưu tiên canh nhịp hồi nhẹ về vùng EMA20 (`{ind['ema20']:.{d}f}`), đặt cắt lỗ SL bắt buộc tại `{plan['sl']:.{d}f}`."
                )
            elif 30 <= score < 55:
                lines.append(
                    f"- **Đánh giá vào lệnh MUA:** Tín hiệu mới ở mức **khá (+{score}đ)**, chưa đạt ngưỡng mạnh `≥ 55đ`. "
                    f"Theo kiểm chứng lịch sử, người mới nên chờ điểm vượt `+55đ` hoặc giá test lại hỗ trợ `{sup1:.{d}f}` bật lên rồi mới mua để tránh nhiễu."
                )
            elif score <= -30:
                lines.append(
                    f"- **Cảnh báo:** KHÔNG NÊN MUA lúc này! Thị trường đang nghiêng về chiều **BÁN ({score}đ)** và khung lớn {analysis['trend_tf']} là **{htf['bias_label']}**. Mua lúc này là bắt dao rơi."
                )
            else:
                lines.append(
                    f"- **Khuyến nghị:** Chưa an toàn để vào lệnh (điểm `{score:+d}/100` — vùng giằng co). Đứng ngoài chờ giá bứt rõ qua `{res1:.{d}f}` hoặc về sàn `{sup1:.{d}f}` có nến rút chân."
                )
        elif any(k in q_low for k in ("lot", "vốn", "rủi ro", "sl", "cắt lỗ")):
            lots = plan.get("sizing", {}).get("lots", 0.01)
            lines.append(
                f"- **Tính quản trị vốn cho tài khoản `${balance:,.0f}` (rủi ro `{risk_pct}%` = `${risk_usd:.2f}/lệnh`):**\n"
                f"  - Biên độ biến động hiện tại `ATR(14) = {ind['atr']:.{d}f}` → khoảng cắt lỗ an toàn `~{plan['risk_distance']:.{d}f}`.\n"
                f"  - Khối lượng khuyến nghị: **`{lots:.2f} lot`**"
                + (f" | SL: `{plan['sl']:.{d}f}` | TP1: `{plan['tp1']:.{d}f}` | TP2: `{plan['tp2']:.{d}f}`." if plan.get("active") else ".")
            )
        elif any(k in q_low for k in ("nến", "candle", "biểu đồ")):
            lines.append(
                f"- **Đọc 8 cây nến {analysis['entry_tf']} gần nhất:** Có **{bull_cnt} nến tăng** và **{bear_cnt} nến giảm**, "
                f"dao động trong biên `{recent_low:.{d}f}` – `{recent_high:.{d}f}`. Giá hiện nằm ở mức **{pos_in_range:.0f}%** của biên độ này "
                f"({'sát đỉnh gần nhất — cẩn thận mua đuổi' if pos_in_range > 80 else 'sát đáy gần nhất — cẩn thận bán đuổi' if pos_in_range < 20 else 'vùng giữa cân bằng'})."
            )
        else:
            lines.append(
                f"- **Tóm tắt nhanh {analysis['symbol']}:** Xu hướng lớn `{analysis['trend_tf']}` đang **{htf['bias_label']}**, "
                f"điểm tổng hợp `{score:+d}/100` ({analysis['verdict_label']}), `RSI = {ind['rsi']:.1f}`, sàn hỗ trợ `{sup1:.{d}f}`, trần kháng cự `{res1:.{d}f}`."
            )
        lines.append("")

    # Full 4-part structured AI report
    lines.append(f"### 1. Bức tranh cấu trúc {analysis['symbol']} ({analysis['entry_tf']} + {analysis['trend_tf']})")
    lines.append(
        f"- **Xu hướng chính ({analysis['trend_tf']}):** **{htf['bias_label']}** (`{htf['score']:+d}/35đ`), `RSI = {htf['rsi']:.1f}`. "
        f"Trong 8 nến `{analysis['entry_tf']}` gần nhất có **{bull_cnt} nến tăng / {bear_cnt} nến giảm**, biên độ `{recent_low:.{d}f} – {recent_high:.{d}f}` (giá đang ở vị trí `{pos_in_range:.0f}%` biên độ)."
    )
    lines.append(
        f"- **Động lượng & vị trí EMA:** `RSI(14) = {ind['rsi']:.1f}`, `MACD Hist = {ind['macd_hist']}`, giá cách `EMA20 ({ind['ema20']:.{d}f})` khoảng **`{ind['dist_ema20_atr']:+.2f} ATR`**."
    )

    lines.append("\n### 2. Kịch bản ưu tiên (Chính)")
    if plan.get("active"):
        dir_vn = "MUA (Buy)" if plan["direction"] == "BUY" else "BÁN (Sell)"
        strength_note = "Tín hiệu MẠNH (đạt ngưỡng tối ưu ≥ 55đ)" if abs(score) >= 55 else "Tín hiệu mức Khá (30–54đ — nên giảm nửa lot hoặc đợi hồi sát EMA20)"
        lines.append(f"- **Ưu tiên {dir_vn}** — *{strength_note}*:")
        lines.append(
            f"  - Vùng vào tham khảo: **`{plan['entry']:.{d}f}`** (đẹp hơn nếu hồi về quanh `EMA20 = {ind['ema20']:.{d}f}`)."
        )
        lines.append(
            f"  - Điểm hủy kịch bản / Cắt lỗ (SL): **`{plan['sl']:.{d}f}`** • Chốt lời TP1: **`{plan['tp1']:.{d}f}`** • TP2: **`{plan['tp2']:.{d}f}`**."
        )
        lines.append(
            f"  - Quản trị vốn (`${balance:,.0f}`, `{risk_pct}%`): khối lượng gợi ý **`{plan['sizing']['lots']:.2f} lot`** (nếu sai mất tối đa ~`${plan['sizing']['actual_risk_usd']:.2f}`)."
        )
    else:
        lines.append("- **Ưu tiên ĐỨNG NGOÀI (Chờ xác nhận):** Hiện chưa có lợi thế xác suất rõ ràng.")
        lines.append(
            f"  - Kịch bản canh **MUA**: chờ giá về test vùng Hỗ trợ **`{sup1:.{d}f}`** có nến rút chân tăng và điểm vượt `+55đ`."
        )
        lines.append(
            f"  - Kịch bản canh **BÁN**: chờ giá chạm Kháng cự **`{res1:.{d}f}`** bị từ chối hoặc phá vỡ hỗ trợ `{sup1:.{d}f}`."
        )

    lines.append("\n### 3. Kịch bản dự phòng & Lưu ý rủi ro")
    if analysis["counter_trend"]:
        lines.append(f"- ⚠️ **Ngược pha khung lớn:** `{analysis['entry_tf']}` đang đi ngược xu hướng `{analysis['trend_tf']}` — người mới nên bỏ qua hoặc chỉ ăn nhịp hồi ngắn.")
    if abs(ind["dist_ema20_atr"]) > 2.0:
        lines.append(f"- ⚠️ **Giá hơi giãn xa EMA20 (`{ind['dist_ema20_atr']:+.1f} ATR`):** Dễ xuất hiện nhịp điều chỉnh kỹ thuật trước khi đi tiếp — không nên FOMO.")
    if ind["rsi"] > 70 or ind["rsi"] < 30:
        lines.append(f"- ⚠️ **RSI cực đoan (`{ind['rsi']:.1f}`):** Thị trường đang ở vùng quá mua/quá bán, chú ý bảo vệ lãi bằng cách dời SL hòa vốn khi chạy đúng hướng.")
    lines.append(
        f"- **Phiên hiện tại:** {analysis['session']['name']} ({analysis['session']['vn_time']} VN) — {analysis['session']['note']}"
    )

    return {
        "mode": "builtin",
        "provider": "AI Phân tích Định lượng Nội bộ (Miễn phí, không cần Key)",
        "model": "Quant-Confluence-Engine v1",
        "generated_at_vn": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%H:%M:%S %d/%m"),
        "markdown": "\n".join(lines),
        "llm_used": False,
        "hint": "Mẹo: Bấm nút ⚙️ Cài đặt AI để dán Google Gemini API Key miễn phí (tạo trong 1 phút tại aistudio.google.com) nếu muốn bật AI LLM trò chuyện tự do chuyên sâu hơn.",
    }


def _call_gemini(api_key: str, model: str, base_url: str, prompt: str) -> str:
    url = f"{base_url.rstrip('/')}/models/{model}:generateContent"
    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT_VI}]},
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.35, "maxOutputTokens": 1200},
    }
    resp = httpx.post(url, params={"key": api_key}, json=payload, timeout=30.0)
    if resp.status_code != 200:
        detail = resp.text[:250]
        raise RuntimeError(f"Gemini API lỗi HTTP {resp.status_code}: {detail}")
    data = resp.json()
    cands = data.get("candidates") or []
    if not cands:
        raise RuntimeError("Gemini không trả về nội dung phản hồi.")
    parts = cands[0].get("content", {}).get("parts") or []
    text = "".join(str(p.get("text", "")) for p in parts).strip()
    if not text:
        raise RuntimeError("Phản hồi từ Gemini bị rỗng.")
    return text


def _call_claude(api_key: str, model: str, base_url: str, prompt: str) -> str:
    url = f"{base_url.rstrip('/')}/messages"
    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
    }
    payload = {
        "model": model,
        "max_tokens": 1400,
        "temperature": 0.35,
        "system": SYSTEM_PROMPT_VI,
        "messages": [{"role": "user", "content": prompt}],
    }
    resp = httpx.post(url, headers=headers, json=payload, timeout=30.0)
    if resp.status_code != 200:
        detail = resp.text[:260]
        raise RuntimeError(f"Claude API lỗi HTTP {resp.status_code}: {detail}")
    data = resp.json()
    content = data.get("content") or []
    text = "".join(
        str(block.get("text", "")) for block in content if block.get("type") == "text"
    ).strip()
    if not text:
        raise RuntimeError("Claude không trả về nội dung phản hồi.")
    return text


def _call_openai_compatible(
    api_key: str, model: str, base_url: str, prompt: str
) -> str:
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = {
        "model": model,
        "temperature": 0.35,
        "max_tokens": 1200,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT_VI},
            {"role": "user", "content": prompt},
        ],
    }
    resp = httpx.post(url, headers=headers, json=payload, timeout=30.0)
    if resp.status_code != 200:
        detail = resp.text[:250]
        raise RuntimeError(f"LLM API lỗi HTTP {resp.status_code}: {detail}")
    data = resp.json()
    choices = data.get("choices") or []
    if not choices:
        raise RuntimeError("API không trả về lựa chọn phản hồi nào.")
    text = str(choices[0].get("message", {}).get("content", "")).strip()
    if not text:
        raise RuntimeError("Nội dung trả về từ AI bị rỗng.")
    return text


def generate_ai_analysis(
    analysis: Dict[str, Any],
    settings_store: AISettingsStore,
    question: Optional[str] = None,
    balance: float = 1000.0,
    risk_pct: float = 1.0,
    backtest_summary: Optional[Dict[str, Any]] = None,
    override_config: Optional[Dict[str, Any]] = None,
    learning_context: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Generate deep AI analysis for the current market snapshot.
    Uses configured LLM (Gemini / Claude / OpenAI / Groq / DeepSeek / Ollama) when available,
    with seamless fallback to the built-in quantitative AI analyst if no key is configured or on network error.
    """
    cfg = dict(override_config) if override_config else settings_store.get_raw()
    provider = str(cfg.get("provider", "gemini")).lower()
    api_key = str(cfg.get("api_key") or "").strip()
    model = str(cfg.get("model") or PROVIDER_DEFAULTS.get(provider, {}).get("model", ""))
    base_url = str(cfg.get("base_url") or PROVIDER_DEFAULTS.get(provider, {}).get("base_url", ""))

    # No API key (and not local Ollama) -> immediate built-in quant AI report
    if not api_key and provider != "ollama":
        rep = _builtin_quant_ai_report(analysis, question=question, balance=balance, risk_pct=risk_pct)
        if learning_context and learning_context.strip():
            rep["markdown"] = (
                rep["markdown"]
                + "\n\n---\n### 🧠 Tự học & Hiệu chỉnh từ Sổ lệnh giả lập của bạn\n"
                + learning_context.strip()
            )
        return rep

    context = _format_market_context(
        analysis,
        balance=balance,
        risk_pct=risk_pct,
        backtest_summary=backtest_summary,
    )
    if learning_context and learning_context.strip():
        context += f"\n\nKINH NGHIỆM TỰ HỌC TỪ LỊCH SỬ LỆNH GIẢ LẬP TRƯỚC ĐÓ:\n{learning_context.strip()}"

    if question and question.strip():
        user_prompt = (
            f"{context}\n\n"
            f"CÂU HỎI CỤ THỂ CỦA NGƯỜI DÙNG: \"{question.strip()}\"\n"
            "Hãy trả lời thẳng vào câu hỏi của người dùng dựa trên số liệu thực tế ở trên, "
            "giải thích dễ hiểu cho người mới, kèm các mốc giá quan trọng (Hỗ trợ/Kháng cự, SL/TP) và lưu ý quản trị rủi ro."
        )
    else:
        user_prompt = (
            f"{context}\n\n"
            "Hãy phân tích chuyên sâu mã này bằng tiếng Việt dễ hiểu cho người mới theo đúng 4 mục:\n"
            "1. **Bức tranh thị trường & Ý nghĩa các đường trên biểu đồ:** giải thích rõ các đường EMA 20/50/200, Hỗ trợ/Kháng cự, RSI, MACD đang nói lên điều gì.\n"
            "2. **Kịch bản ưu tiên (Chính):** nên Mua, Bán hay Đứng ngoài? Nêu rõ vùng vào đẹp, điểm cắt lỗ (SL), chốt lời (TP1/TP2) và quản trị vốn.\n"
            "3. **Kịch bản dự phòng:** giá phá mốc nào thì kịch bản chính bị sai?\n"
            "4. **Bài học tự hiệu chỉnh & Lưu ý cho người mới:** áp dụng kinh nghiệm từ sổ lệnh trước (nếu có) và chỉ ra các bẫy dễ dính lúc này."
        )

    try:
        if provider == "gemini":
            md = _call_gemini(api_key=api_key, model=model, base_url=base_url, prompt=user_prompt)
        elif provider == "claude":
            md = _call_claude(api_key=api_key, model=model, base_url=base_url, prompt=user_prompt)
        else:
            md = _call_openai_compatible(api_key=api_key, model=model, base_url=base_url, prompt=user_prompt)

        return {
            "mode": "llm",
            "provider": PROVIDER_DEFAULTS.get(provider, {}).get("label", provider),
            "model": model,
            "generated_at_vn": (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%H:%M:%S %d/%m"),
            "markdown": md,
            "llm_used": True,
            "hint": "",
        }
    except Exception as exc:
        fallback = _builtin_quant_ai_report(analysis, question=question, balance=balance, risk_pct=risk_pct)
        fallback["hint"] = f"⚠️ Gọi AI ({provider}/{model}) gặp lỗi: {exc}. Đã tự chuyển sang AI Định lượng Nội bộ để không gián đoạn."
        return fallback


def test_ai_connection(override_config: Dict[str, Any]) -> Dict[str, Any]:
    provider = str(override_config.get("provider", "gemini")).lower()
    api_key = str(override_config.get("api_key") or "").strip()
    model = str(override_config.get("model") or PROVIDER_DEFAULTS.get(provider, {}).get("model", ""))
    base_url = str(override_config.get("base_url") or PROVIDER_DEFAULTS.get(provider, {}).get("base_url", ""))
    if not api_key and provider != "ollama":
        return {"ok": False, "message": "Chưa nhập API Key."}

    ping = "Hãy trả lời đúng 1 câu tiếng Việt: Kết nối AI thành công và sẵn sàng phân tích chứng khoán."
    try:
        if provider == "gemini":
            reply = _call_gemini(api_key=api_key, model=model, base_url=base_url, prompt=ping)
        elif provider == "claude":
            reply = _call_claude(api_key=api_key, model=model, base_url=base_url, prompt=ping)
        else:
            reply = _call_openai_compatible(api_key=api_key, model=model, base_url=base_url, prompt=ping)
        return {
            "ok": True,
            "provider": PROVIDER_DEFAULTS.get(provider, {}).get("label", provider),
            "model": model,
            "message": reply[:220],
        }
    except Exception as exc:
        return {"ok": False, "message": str(exc)}


def generate_ai_journal_review(
    journal_summary: str,
    override_config: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """AI Self-Learning Post-Mortem: reviews closed virtual trades to extract adaptive decision rules."""
    cfg = dict(override_config) if override_config else {}
    provider = str(cfg.get("provider", "gemini")).lower()
    api_key = str(cfg.get("api_key") or "").strip()
    model = str(cfg.get("model") or PROVIDER_DEFAULTS.get(provider, {}).get("model", ""))
    base_url = str(cfg.get("base_url") or PROVIDER_DEFAULTS.get(provider, {}).get("base_url", ""))
    now_vn = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=7)).strftime("%H:%M:%S %d/%m")

    if not api_key and provider != "ollama":
        md = (
            "### 🧠 Báo cáo Tự Học (AI Định lượng Nội bộ)\n\n"
            f"{journal_summary}\n\n"
            "#### Quy tắc tự hiệu chỉnh cho các lệnh tiếp theo:\n"
            "1. **Ưu tiên tín hiệu đồng pha đa khung:** chỉ mở lệnh khi xu hướng khung lớn và khung nhỏ cùng chiều.\n"
            "2. **Nâng bộ lọc điểm nếu Win Rate < 45%:** tăng ngưỡng điểm tối thiểu lên `≥ 45` hoặc `≥ 55` để bỏ qua vùng đi ngang.\n"
            "3. **Giữ kỷ luật SL/TP:** tuyệt đối không đóng non lệnh lãi sớm hơn tỷ lệ `R:R 1:1.5`, và không nới rộng SL.\n"
            "4. **Gắn API Gemini / Claude / OpenAI / Groq** để nhận phân tích sâu từng mã và gợi ý điều chỉnh chiến lược cá nhân hóa."
        )
        return {
            "mode": "builtin",
            "provider": "AI Tự Học Định lượng Nội bộ (Miễn phí)",
            "model": "self-learning-quant-v2",
            "generated_at_vn": now_vn,
            "markdown": md,
            "llm_used": False,
            "hint": "",
        }

    prompt = (
        "Dưới đây là thống kê thực tế các lệnh giả lập (Paper Trading) của người dùng / AI trong thời gian qua:\n\n"
        f"{journal_summary}\n\n"
        "Hãy đóng vai Cố vấn Tự Học AI và phân tích ngắn gọn bằng tiếng Việt theo 4 mục:\n"
        "1. **Đánh giá độ chính xác dự báo:** Tỷ lệ thắng & R:R hiện tại có bền vững không?\n"
        "2. **Điểm mạnh (Setup đang hiệu quả):** Chiều lệnh / nhóm mã / mức điểm nào đang cho kết quả tốt nhất?\n"
        "3. **Điểm yếu cần khắc phục:** Sai lầm nào lặp lại nhiều nhất (ngược xu hướng, vào khi điểm thấp, RSI cực đoan...)?\n"
        "4. **Bộ quy tắc tự hiệu chỉnh cho 10 lệnh tiếp theo:** Đưa ra đúng 3 quy tắc cụ thể, đo lường được (ví dụ: ngưỡng điểm tối thiểu, rủi ro %, điều kiện lọc xu hướng)."
    )
    try:
        if provider == "gemini":
            md = _call_gemini(api_key=api_key, model=model, base_url=base_url, prompt=prompt)
        elif provider == "claude":
            md = _call_claude(api_key=api_key, model=model, base_url=base_url, prompt=prompt)
        else:
            md = _call_openai_compatible(api_key=api_key, model=model, base_url=base_url, prompt=prompt)
        return {
            "mode": "llm",
            "provider": PROVIDER_DEFAULTS.get(provider, {}).get("label", provider),
            "model": model,
            "generated_at_vn": now_vn,
            "markdown": md,
            "llm_used": True,
            "hint": "",
        }
    except Exception as exc:
        return {
            "mode": "builtin",
            "provider": "AI Tự Học Định lượng Nội bộ (Fallback)",
            "model": "self-learning-quant-v2",
            "generated_at_vn": now_vn,
            "markdown": f"### 🧠 Tóm tắt tự học\n\n{journal_summary}",
            "llm_used": False,
            "hint": f"⚠️ Lỗi gọi {provider}: {exc}",
        }
