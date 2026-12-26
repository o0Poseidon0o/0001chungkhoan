import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Briefcase,
  KeyRound,
  Loader2,
  Radar,
  Radio,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { askAIAnalysis, getAnalysis, getLiveTick, getSymbols, scanCategory } from '../api';
import { CandlestickChart } from './CandlestickChart';
import { formatPrice } from '../store/localStore';
import type {
  AIResponse,
  AnalysisResponse,
  LocalAISettings,
  MarketCategory,
  ScanItem,
  SymbolItem,
} from '../types';

interface Props {
  symbol: string;
  onSymbolChange: (sym: string) => void;
  aiSettings: LocalAISettings;
  onSaveAISettings: (s: LocalAISettings) => void;
  onOpenPaperTrade: (params: {
    symbol: string;
    direction: 'BUY' | 'SELL';
    entryPrice: number;
    sl: number;
    tp1: number;
    riskPct: number;
    digits: number;
    note: string;
    score?: number;
  }) => void;
}

const TF_PRESETS = [
  { label: 'Đầu tư cổ phiếu (H4 / D1)', entry: 'H4', trend: 'D1' },
  { label: 'Trung hạn (H1 / H4)', entry: 'H1', trend: 'H4' },
  { label: 'Lướt sóng (M15 / H1)', entry: 'M15', trend: 'H1' },
  { label: 'Siêu ngắn (M5 / M15)', entry: 'M5', trend: 'M15' },
];

const QUICK_AI_QUESTIONS = [
  'Người mới có nên mua mã này lúc này không?',
  'Giải thích vùng Hỗ trợ, Kháng cự và điểm cắt lỗ an toàn?',
  'Xu hướng lớn và ngắn hạn có đang đồng thuận không?',
];

export function MarketLab({
  symbol,
  onSymbolChange,
  aiSettings,
  onSaveAISettings,
  onOpenPaperTrade,
}: Props) {
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [allSymbols, setAllSymbols] = useState<SymbolItem[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('vn_stocks');
  const [customSearch, setCustomSearch] = useState<string>('');

  const [entryTf, setEntryTf] = useState<string>('H4');
  const [trendTf, setTrendTf] = useState<string>('D1');
  const [balance, setBalance] = useState<number>(10000);
  const [riskPct, setRiskPct] = useState<number>(1.5);
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [showEmas, setShowEmas] = useState<boolean>(true);
  const [showLevels, setShowLevels] = useState<boolean>(true);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [data, setData] = useState<AnalysisResponse | null>(null);

  // Live auto-refresh state (polls lightweight /api/tick every 5s when enabled)
  const [autoLive, setAutoLive] = useState<boolean>(true);
  const [liveBid, setLiveBid] = useState<number | null>(null);
  const [liveDirection, setLiveDirection] = useState<'up' | 'down' | 'flat'>('flat');
  const [lastTickTime, setLastTickTime] = useState<string>('');

  // AI Tutor state
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiQuestion, setAiQuestion] = useState<string>('');
  const [aiRes, setAiRes] = useState<AIResponse | null>(null);
  const [aiError, setAiError] = useState<string>('');
  const [showAiModal, setShowAiModal] = useState<boolean>(false);
  const [draftAi, setDraftAi] = useState<LocalAISettings>(aiSettings);

  // Scanner state
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanItems, setScanItems] = useState<ScanItem[] | null>(null);

  // Paper trade toast
  const [tradeToast, setTradeToast] = useState<string>('');

  useEffect(() => {
    getSymbols('all')
      .then((res) => {
        setCategories(res.categories);
        setAllSymbols(res.symbols);
      })
      .catch(() => {
        // fallback handled gracefully
      });
  }, []);

  const loadAnalysis = async (sym = symbol, etf = entryTf, ttf = trendTf, isDemo = demoMode) => {
    setLoading(true);
    setError('');
    try {
      const res = await getAnalysis({
        symbol: sym,
        entry_tf: etf,
        trend_tf: ttf,
        balance,
        risk_pct: riskPct,
        demo: isDemo,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu thị trường.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalysis(symbol, entryTf, trendTf, demoMode);
    setAiRes(null);
    setLiveBid(null);
    setLiveDirection('flat');
    setLastTickTime('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, entryTf, trendTf, demoMode]);

  useEffect(() => {
    if (!autoLive || !data?.analysis) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const tick = await getLiveTick(symbol, demoMode);
        if (cancelled) return;
        setLiveBid((prev) => {
          if (prev !== null && tick.bid !== prev) {
            setLiveDirection(tick.bid > prev ? 'up' : 'down');
          }
          return tick.bid;
        });
        setLastTickTime(new Date().toLocaleTimeString('vi-VN', { hour12: false }));
      } catch {
        // silent retry on next interval
      }
    };
    const timer = window.setInterval(poll, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [autoLive, symbol, demoMode, data?.analysis]);

  const handleRunAI = async (customQ?: string) => {
    setAiLoading(true);
    setAiError('');
    try {
      const res = await askAIAnalysis({
        symbol,
        entry_tf: entryTf,
        trend_tf: trendTf,
        balance,
        risk_pct: riskPct,
        question: customQ ?? (aiQuestion.trim() || undefined),
        demo: demoMode,
        aiSettings,
      });
      setAiRes(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Lỗi khi gọi Trợ lý AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleScanGroup = async () => {
    setScanning(true);
    try {
      const res = await scanCategory(activeCategory, entryTf, trendTf);
      setScanItems(res.items);
    } catch {
      setScanItems([]);
    } finally {
      setScanning(false);
    }
  };

  const handleQuickPaperTrade = (dir: 'BUY' | 'SELL') => {
    if (!data?.analysis) return;
    const a = data.analysis;
    const digits = a.tick.digits ?? 2;
    const entry = dir === 'BUY' ? a.tick.ask : a.tick.bid;
    const atr = Math.max(a.indicators.atr || entry * 0.015, entry * 0.005);
    const plan = a.trade_plan;

    const usePlan = plan.active && plan.direction === dir && plan.sl && plan.tp1;
    const sl = usePlan ? Number(plan.sl) : Number((dir === 'BUY' ? entry - atr * 1.5 : entry + atr * 1.5).toFixed(digits));
    const tp1 = usePlan ? Number(plan.tp1) : Number((dir === 'BUY' ? entry + atr * 2.25 : entry - atr * 2.25).toFixed(digits));

    onOpenPaperTrade({
      symbol: a.symbol,
      direction: dir,
      entryPrice: entry,
      sl,
      tp1,
      riskPct,
      digits,
      note: `${a.verdict_label} (${a.score >= 0 ? '+' : ''}${a.score}đ) • ${a.beginner_summary.headline}`,
      score: a.score,
    });
    setTradeToast(`Đã mở lệnh giả lập ${dir} ${a.symbol} với SL/TP tự động!`);
    setTimeout(() => setTradeToast(''), 4000);
  };

  const filteredSymbols = allSymbols.filter((s) => s.category === activeCategory);
  const analysis = data?.analysis;

  const verdictBadgeClass = (verdict?: string) => {
    if (verdict === 'STRONG_BUY' || verdict === 'BUY')
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (verdict === 'STRONG_SELL' || verdict === 'SELL')
      return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  };

  return (
    <div className="space-y-5">
      {/* Market Selector Bar */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCategory(cat.id);
                  setScanItems(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  activeCategory === cat.id
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cat.icon} {cat.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (customSearch.trim()) {
                onSymbolChange(customSearch.trim().toUpperCase());
              }
            }}
            className="flex items-center gap-1.5"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={customSearch}
                onChange={(e) => setCustomSearch(e.target.value)}
                placeholder="Tìm mã (vd: FPT.VN, AMD...)"
                className="w-48 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Xem
            </button>
          </form>
        </div>

        {/* Symbol Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {filteredSymbols.map((s) => (
            <button
              key={s.name}
              onClick={() => onSymbolChange(s.name)}
              title={s.description}
              className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                symbol.toUpperCase() === s.name.toUpperCase()
                  ? 'border-sky-400 bg-sky-500/20 font-semibold text-sky-200'
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="font-semibold">{s.name}</span>
              <span className="ml-1.5 text-[11px] text-slate-400">{s.short}</span>
            </button>
          ))}
        </div>

        {/* Controls row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={`${entryTf}|${trendTf}`}
              onChange={(e) => {
                const [et, tt] = e.target.value.split('|');
                setEntryTf(et);
                setTrendTf(tt);
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
            >
              {TF_PRESETS.map((p) => (
                <option key={p.label} value={`${p.entry}|${p.trend}`}>
                  {p.label}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-1.5 text-xs text-slate-400">
              <span>Rủi ro %:</span>
              <input
                type="number"
                min="0.5"
                max="5"
                step="0.5"
                value={riskPct}
                onChange={(e) => setRiskPct(Number(e.target.value) || 1)}
                className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={showEmas}
                onChange={(e) => setShowEmas(e.target.checked)}
                className="accent-emerald-500"
              />
              EMA 20/50/200
            </label>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={showLevels}
                onChange={(e) => setShowLevels(e.target.checked)}
                className="accent-emerald-500"
              />
              Hỗ trợ / Kháng cự / SL-TP
            </label>

            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-amber-300">
              <input
                type="checkbox"
                checked={demoMode}
                onChange={(e) => setDemoMode(e.target.checked)}
                className="accent-amber-500"
              />
              Chế độ Demo mô phỏng
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAutoLive((v) => !v)}
              title="Bật/tắt tự động cập nhật giá live mỗi 5 giây"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                autoLive
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${autoLive ? 'animate-pulse text-emerald-400' : ''}`} />
              {autoLive ? 'Live 5s: BẬT' : 'Live 5s: TẮT'}
            </button>
            <button
              onClick={handleScanGroup}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
            >
              {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
              Quét tín hiệu cả nhóm
            </button>
            <button
              onClick={() => loadAnalysis()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          </div>
        </div>
      </div>

      {/* Group Scanner Results */}
      {scanItems && (
        <div className="rounded-2xl border border-sky-500/30 bg-slate-900/90 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-sky-300">
              📡 Kết quả quét nhanh nhóm ({scanItems.length} mã) — Nhấn vào mã để xem chi tiết
            </h3>
            <button
              onClick={() => setScanItems(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Đóng
            </button>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {scanItems.map((item) => (
              <button
                key={item.symbol}
                onClick={() => onSymbolChange(item.symbol)}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-left transition hover:border-sky-500/50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">{item.symbol}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      item.score >= 30
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : item.score <= -30
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.score >= 0 ? `+${item.score}` : item.score}đ
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">{item.short}</div>
                {item.ok ? (
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-mono text-slate-200">
                      {formatPrice(item.bid, item.digits ?? 2)}
                    </span>
                    <span className="text-slate-400">RSI {item.rsi?.toFixed(0)}</span>
                  </div>
                ) : (
                  <div className="mt-1 text-[11px] text-rose-400">Không có dữ liệu</div>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {tradeToast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-sm text-emerald-200">
          ✅ {tradeToast}
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          <div>
            <p className="font-semibold">Không thể tải dữ liệu cho {symbol}</p>
            <p className="mt-0.5 text-xs text-rose-300">{error}</p>
            <button
              onClick={() => setDemoMode(true)}
              className="mt-2 rounded-lg bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-300 hover:bg-amber-500/30"
            >
              Chuyển sang Chế độ Demo mô phỏng để học ngay
            </button>
          </div>
        </div>
      )}

      {loading && !analysis && (
        <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/60">
          <div className="flex items-center gap-2 text-sm text-slate-300">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
            Đang tải dữ liệu thị trường & tính chỉ báo cho {symbol}...
          </div>
        </div>
      )}

      {analysis && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Chart + Beginner Explanation */}
          <div className="space-y-5 lg:col-span-8">
            <CandlestickChart
              analysis={analysis}
              showEmas={showEmas}
              showLevels={showLevels}
            />

            {/* Beginner Summary Card */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                  <h3 className="text-base font-bold text-white">
                    Giải thích dễ hiểu cho người mới
                  </h3>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${verdictBadgeClass(
                    analysis.verdict
                  )}`}
                >
                  {analysis.verdict_label} ({analysis.score >= 0 ? '+' : ''}
                  {analysis.score} / 100 điểm)
                </span>
              </div>

              <p className="mt-3 rounded-xl bg-slate-950/70 p-3.5 text-sm font-medium text-slate-100">
                {analysis.beginner_summary.headline}
              </p>

              <div className="mt-3 space-y-2">
                {analysis.beginner_summary.steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-300"
                  >
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-emerald-400">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>

              {/* Technical Indicators Strip */}
              <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-4 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Giá hiện tại</span>
                    {lastTickTime && (
                      <span className="text-[10px] text-emerald-400">{lastTickTime}</span>
                    )}
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-bold ${
                      liveDirection === 'up'
                        ? 'text-emerald-400'
                        : liveDirection === 'down'
                          ? 'text-rose-400'
                          : 'text-white'
                    }`}
                  >
                    {formatPrice(liveBid ?? analysis.tick.bid, analysis.tick.digits)}
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-slate-500" title={data?.provider_label}>
                    {data?.provider_label}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <div className="text-[11px] text-slate-400">RSI (14) — Độ nóng</div>
                  <div
                    className={`mt-0.5 font-mono text-sm font-bold ${
                      analysis.indicators.rsi > 70
                        ? 'text-rose-400'
                        : analysis.indicators.rsi < 30
                          ? 'text-emerald-400'
                          : 'text-sky-300'
                    }`}
                  >
                    {analysis.indicators.rsi.toFixed(1)}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <div className="text-[11px] text-slate-400">Xu hướng {analysis.trend_tf}</div>
                  <div className="mt-0.5 text-sm font-bold text-slate-100">
                    {analysis.htf.bias_label}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <div className="text-[11px] text-slate-400">Biên độ ATR (14)</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-amber-300">
                    {formatPrice(analysis.indicators.atr, analysis.tick.digits)}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Trade Plan + Paper Trade + AI Tutor */}
          <div className="space-y-5 lg:col-span-4">
            {/* Risk-Managed Plan & Quick Paper Trade */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Briefcase className="h-4 w-4 text-sky-400" />
                  Kế hoạch mẫu & Thực hành Tiền Ảo
                </h3>
                <span className="text-[11px] text-slate-400">Rủi ro {riskPct}%</span>
              </div>

              {analysis.trade_plan.active ? (
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between rounded-lg bg-slate-950 p-2.5">
                    <span className="text-slate-400">Hướng ưu tiên</span>
                    <span
                      className={`font-bold ${
                        analysis.trade_plan.direction === 'BUY'
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {analysis.trade_plan.direction === 'BUY' ? 'MUA (BUY)' : 'BÁN (SELL)'}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-slate-950 p-2.5">
                    <span className="text-slate-400">Vùng vào tham khảo</span>
                    <span className="font-mono font-semibold text-white">
                      {formatPrice(analysis.trade_plan.entry, analysis.tick.digits)}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-slate-950 p-2.5">
                    <span className="text-rose-400">Điểm Cắt lỗ (SL)</span>
                    <span className="font-mono font-semibold text-rose-300">
                      {formatPrice(analysis.trade_plan.sl, analysis.tick.digits)}
                    </span>
                  </div>
                  <div className="flex justify-between rounded-lg bg-slate-950 p-2.5">
                    <span className="text-emerald-400">Chốt lời TP1 (1:{analysis.trade_plan.rr1 ?? 1.5})</span>
                    <span className="font-mono font-semibold text-emerald-300">
                      {formatPrice(analysis.trade_plan.tp1, analysis.tick.digits)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200">
                  Hiện tại điểm tín hiệu đang ở vùng trung tính ({analysis.score}đ). Theo kỷ luật
                  đầu tư hợp lý, người mới nên <strong>đứng ngoài quan sát</strong>. Nếu muốn thử
                  nghiệm giả lập, bạn vẫn có thể bấm nút bên dưới.
                </p>
              )}

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  onClick={() => handleQuickPaperTrade('BUY')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                >
                  <TrendingUp className="h-3.5 w-3.5" />
                  Giả lập MUA
                </button>
                <button
                  onClick={() => handleQuickPaperTrade('SELL')}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-bold text-white transition hover:bg-rose-400"
                >
                  <TrendingDown className="h-3.5 w-3.5" />
                  Giả lập BÁN
                </button>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Lệnh giả lập tự động đặt SL & TP1, lưu trong tab <strong>Giả Lập Tiền Ảo</strong> trên
                trình duyệt của bạn.
              </p>
            </div>

            {/* AI Tutor Panel */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Bot className="h-4 w-4 text-emerald-400" />
                  Trợ Lý AI Giải Thích
                </h3>
                <button
                  onClick={() => {
                    setDraftAi(aiSettings);
                    setShowAiModal(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
                >
                  <KeyRound className="h-3 w-3" />
                  {aiSettings.apiKey ? 'Đã gắn API Key' : 'Gắn API Key (Tùy chọn)'}
                </button>
              </div>

              <p className="mt-1.5 text-xs text-slate-400">
                Miễn phí 100% với AI định lượng nội bộ, hoặc gắn Google Gemini / OpenAI / Groq API
                key cá nhân (chỉ lưu trên trình duyệt của bạn).
              </p>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {QUICK_AI_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    onClick={() => {
                      setAiQuestion(q);
                      handleRunAI(q);
                    }}
                    className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-left text-[11px] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-200"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleRunAI();
                }}
                className="mt-3 flex gap-2"
              >
                <input
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  placeholder={`Hỏi AI về ${symbol}...`}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Hỏi
                </button>
              </form>

              {aiError && <p className="mt-2 text-xs text-rose-400">{aiError}</p>}

              {aiRes && (
                <div className="mt-4 max-h-96 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 text-xs leading-relaxed text-slate-200">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2 text-[11px] text-slate-400">
                    <span>{aiRes.ai.provider}</span>
                    <span>{aiRes.ai.generated_at_vn}</span>
                  </div>
                  {aiRes.ai.hint && (
                    <p className="mb-2 rounded bg-amber-500/10 p-2 text-[11px] text-amber-300">
                      {aiRes.ai.hint}
                    </p>
                  )}
                  <div className="whitespace-pre-wrap font-sans">{aiRes.ai.markdown}</div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Optional Browser-Only AI Key Modal */}
      {showAiModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-base font-bold text-white">Cấu hình AI cá nhân (Lưu tại trình duyệt)</h3>
            <p className="mt-1 text-xs text-slate-400">
              API Key chỉ lưu trong <code className="text-emerald-300">localStorage</code> trên máy
              của bạn, không lưu lên máy chủ. Để trống nếu muốn dùng AI định lượng miễn phí có sẵn.
            </p>

            <div className="mt-4 space-y-3">
              <label className="block text-xs text-slate-300">
                Nhà cung cấp AI
                <select
                  value={draftAi.provider}
                  onChange={(e) => {
                    const p = e.target.value as LocalAISettings['provider'];
                    const defaults: Record<LocalAISettings['provider'], { model: string; baseUrl: string }> = {
                      gemini: { model: 'gemini-2.5-flash', baseUrl: 'https://generativelanguage.googleapis.com/v1beta' },
                      openai: { model: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1' },
                      groq: { model: 'llama-3.3-70b-versatile', baseUrl: 'https://api.groq.com/openai/v1' },
                      deepseek: { model: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1' },
                      custom: { model: 'openai/gpt-4o-mini', baseUrl: 'https://openrouter.ai/api/v1' },
                    };
                    setDraftAi({ ...draftAi, provider: p, ...defaults[p] });
                  }}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="gemini">Google Gemini (Miễn phí tại aistudio.google.com)</option>
                  <option value="groq">Groq (Siêu nhanh, có gói miễn phí)</option>
                  <option value="openai">OpenAI (GPT-4o-mini)</option>
                  <option value="deepseek">DeepSeek</option>
                  <option value="custom">OpenRouter / OpenAI-Compatible</option>
                </select>
              </label>

              <label className="block text-xs text-slate-300">
                API Key
                <input
                  type="password"
                  value={draftAi.apiKey}
                  onChange={(e) => setDraftAi({ ...draftAi, apiKey: e.target.value })}
                  placeholder="Dán API Key của bạn (hoặc để trống)..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </label>

              <label className="block text-xs text-slate-300">
                Model
                <input
                  value={draftAi.model}
                  onChange={(e) => setDraftAi({ ...draftAi, model: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
              </label>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setShowAiModal(false)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                onClick={() => {
                  onSaveAISettings(draftAi);
                  setShowAiModal(false);
                }}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Lưu cấu hình
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
