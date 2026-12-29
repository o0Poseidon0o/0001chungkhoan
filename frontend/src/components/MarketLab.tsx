import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Brain,
  Briefcase,
  CheckCircle2,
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
import { SimpleMarketView, type ChartSpan } from './SimpleMarketView';
import { SymbolSelfLearnerCard } from './SymbolSelfLearnerCard';
import {
  evaluateSymbolDecision,
  formatPrice,
  type OpenTradeInput,
} from '../store/localStore';
import type {
  AIResponse,
  AnalysisData,
  AnalysisResponse,
  LocalAISettings,
  MarketCategory,
  MarketState,
  ScanItem,
  SelfLearningStats,
  SymbolItem,
  SymbolLearnedModel,
  TickData,
} from '../types';

interface Props {
  simple: boolean;
  equity: number;
  onGoToPaper: () => void;
  symbol: string;
  onSymbolChange: (sym: string) => void;
  aiSettings: LocalAISettings;
  onOpenAIModal: () => void;
  symbolModel: SymbolLearnedModel | null;
  onModelTrained: (model: SymbolLearnedModel) => void;
  selfLearning: SelfLearningStats;
  onOpenPaperTrade: (params: OpenTradeInput) => void;
}

const TF_PRESETS = [
  { label: 'Đầu tư cổ phiếu (H4 / D1)', entry: 'H4', trend: 'D1' },
  { label: 'Trung hạn (H1 / H4)', entry: 'H1', trend: 'H4' },
  { label: 'Lướt sóng (M15 / H1)', entry: 'M15', trend: 'H1' },
  { label: 'Siêu ngắn (M5 / M15)', entry: 'M5', trend: 'M15' },
];

const MARKET_STATE_BADGE: Record<MarketState, { text: string; cls: string }> = {
  REGULAR: { text: '🟢 Đang giao dịch', cls: 'bg-emerald-500/15 text-emerald-300' },
  PRE: { text: '🟡 Trước giờ mở cửa', cls: 'bg-amber-500/15 text-amber-300' },
  POST: { text: '🟡 Sau giờ đóng cửa', cls: 'bg-amber-500/15 text-amber-300' },
  BREAK: { text: '🟡 Nghỉ trưa', cls: 'bg-amber-500/15 text-amber-300' },
  CLOSED: { text: '🔴 Thị trường đóng cửa', cls: 'bg-rose-500/15 text-rose-300' },
};

const formatVnTime = (ts?: number) =>
  ts
    ? new Date(ts * 1000).toLocaleString('vi-VN', {
        timeZone: 'Asia/Ho_Chi_Minh',
        hour12: false,
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '';

const QUICK_AI_QUESTIONS = [
  'Các đường trên biểu đồ hiện tại đang nói lên điều gì?',
  'Người mới có nên mua mã này lúc này không?',
  'Giải thích vùng Hỗ trợ, Kháng cự và điểm cắt lỗ an toàn?',
  'Dựa vào lịch sử tự học sổ lệnh của tôi, lệnh này có rủi ro gì không?',
];

export function MarketLab({
  simple,
  equity,
  onGoToPaper,
  symbol,
  onSymbolChange,
  aiSettings,
  onOpenAIModal,
  symbolModel,
  onModelTrained,
  selfLearning,
  onOpenPaperTrade,
}: Props) {
  const [categories, setCategories] = useState<MarketCategory[]>([]);
  const [allSymbols, setAllSymbols] = useState<SymbolItem[]>([]);
  const [activeCategory, setActiveCategory] = useState<string>('vn_stocks');
  const [customSearch, setCustomSearch] = useState<string>('');

  const [entryTf, setEntryTf] = useState<string>('H4');
  const [trendTf, setTrendTf] = useState<string>('D1');
  const [balance] = useState<number>(10000);
  const [riskPct, setRiskPct] = useState<number>(1.5);
  const [demoMode, setDemoMode] = useState<boolean>(false);

  // Chart layer toggles
  const [showEmas, setShowEmas] = useState<boolean>(true);
  const [showLevels, setShowLevels] = useState<boolean>(true);
  const [showTrendlines, setShowTrendlines] = useState<boolean>(true);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);
  const [showSubCharts, setShowSubCharts] = useState<boolean>(true);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [data, setData] = useState<AnalysisResponse | null>(null);

  // Live 5s auto-refresh state
  const [autoLive, setAutoLive] = useState<boolean>(true);
  const [liveTick, setLiveTick] = useState<TickData | null>(null);
  const [liveFailed, setLiveFailed] = useState<boolean>(false);
  const [liveDirection, setLiveDirection] = useState<'up' | 'down' | 'flat'>('flat');
  const requestIdRef = useRef(0);

  // AI Tutor state
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiQuestion, setAiQuestion] = useState<string>('');
  const [aiRes, setAiRes] = useState<AIResponse | null>(null);
  const [aiError, setAiError] = useState<string>('');

  // Scanner state
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanItems, setScanItems] = useState<ScanItem[] | null>(null);
  // Beginner chart: 5-minute candles, where live moves are big enough to see
  const [chartSpan, setChartSpan] = useState<ChartSpan>('today');
  const [todayAnalysis, setTodayAnalysis] = useState<AnalysisData | null>(null);
  const [todayFailed, setTodayFailed] = useState<boolean>(false);
  const [boughtSymbol, setBoughtSymbol] = useState<string>('');
  const [tradeToast, setTradeToast] = useState<string>('');

  useEffect(() => {
    getSymbols('all')
      .then((res) => {
        setCategories(res.categories);
        setAllSymbols(res.symbols);
      })
      .catch(() => {});
  }, []);

  // silent = background refresh: keeps the current chart on screen and ignores failures
  // Keep the group in step with a symbol chosen elsewhere (search, paper trades, lessons)
  useEffect(() => {
    const found = allSymbols.find((s) => s.name === symbol.toUpperCase());
    if (found) setActiveCategory(found.category);
  }, [symbol, allSymbols]);

  // The beginner view always reads real prices on the calm H4 / D1 timeframes
  useEffect(() => {
    if (!simple) return;
    setEntryTf('H4');
    setTrendTf('D1');
    setDemoMode(false);
    setAutoLive(true);
  }, [simple]);

  const loadAnalysis = async (
    sym = symbol,
    etf = entryTf,
    ttf = trendTf,
    isDemo = demoMode,
    silent = false
  ) => {
    const requestId = ++requestIdRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const res = await getAnalysis({
        symbol: sym,
        entry_tf: etf,
        trend_tf: ttf,
        balance,
        risk_pct: riskPct,
        demo: isDemo,
      });
      // A slower answer for a previously selected symbol must not replace the current one
      if (requestId !== requestIdRef.current) return;
      setData(res);
      setError('');
    } catch (err) {
      if (silent || requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu thị trường.');
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalysis(symbol, entryTf, trendTf, demoMode);
    setAiRes(null);
    setLiveTick(null);
    setLiveFailed(false);
    setLiveDirection('flat');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, entryTf, trendTf, demoMode]);

  const hasAnalysis = Boolean(data?.analysis);

  useEffect(() => {
    if (!autoLive || !hasAnalysis) return;
    let cancelled = false;
    let failures = 0;
    const poll = async () => {
      if (document.hidden) return;
      try {
        const tick = await getLiveTick(symbol, demoMode);
        if (cancelled) return;
        failures = 0;
        setLiveFailed(false);
        setLiveTick((prev) => {
          if (prev && tick.bid !== prev.bid) {
            setLiveDirection(tick.bid > prev.bid ? 'up' : 'down');
          }
          return tick;
        });
      } catch {
        failures += 1;
        if (!cancelled && failures >= 3) setLiveFailed(true);
      }
    };
    poll();
    const timer = window.setInterval(poll, 5000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [autoLive, symbol, demoMode, hasAnalysis]);

  // While the market trades, reload candles + indicators every minute so new bars appear
  const marketState = liveTick?.market_state ?? null;
  useEffect(() => {
    if (!autoLive || demoMode || !hasAnalysis) return;
    if (marketState && marketState !== 'REGULAR') return;
    const timer = window.setInterval(() => {
      if (!document.hidden) loadAnalysis(symbol, entryTf, trendTf, false, true);
    }, 60000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLive, demoMode, hasAnalysis, marketState, symbol, entryTf, trendTf, riskPct]);

  const wantToday = simple && chartSpan === 'today';
  const refreshToday = wantToday && (!marketState || marketState === 'REGULAR');
  useEffect(() => {
    if (!wantToday) return;
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const res = await getAnalysis({
          symbol,
          entry_tf: 'M5',
          trend_tf: 'M15',
          balance,
          risk_pct: 1.5,
        });
        if (cancelled) return;
        setTodayAnalysis(res.analysis);
        setTodayFailed(!res.analysis);
      } catch {
        if (!cancelled) setTodayFailed(true);
      }
    };
    setTodayFailed(false);
    load();
    const timer = refreshToday ? window.setInterval(load, 60000) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [wantToday, refreshToday, symbol, balance]);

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
        learningContext: selfLearning.promptSummary || undefined,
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

  const buildPaperOrder = (dir: 'BUY' | 'SELL', useLearnedParams = false) => {
    if (!data?.analysis) return null;
    const a = data.analysis;
    const digits = a.tick.digits ?? 2;
    const priceNow = chartTick ?? a.tick;
    const entry = dir === 'BUY' ? priceNow.ask : priceNow.bid;
    const atr = Math.max(a.indicators.atr || entry * 0.015, entry * 0.005);
    const plan = a.trade_plan;
    const rr = useLearnedParams && symbolModel ? symbolModel.learned_rules.tp_rr : 1.5;
    const chosenRisk =
      useLearnedParams && symbolModel ? symbolModel.learned_rules.recommended_risk_pct : riskPct;

    // The live price may already have moved past the plan's SL/TP
    const planStillValid =
      plan.sl && plan.tp1
        ? dir === 'BUY'
          ? plan.sl < entry && entry < plan.tp1
          : plan.tp1 < entry && entry < plan.sl
        : false;
    const usePlan = !useLearnedParams && plan.active && plan.direction === dir && planStillValid;
    const slDist = atr * 1.5;
    const sl = usePlan
      ? Number(plan.sl)
      : Number((dir === 'BUY' ? Math.max(entry - slDist, 0.01) : entry + slDist).toFixed(digits));
    const tp1 = usePlan
      ? Number(plan.tp1)
      : Number(
          (dir === 'BUY' ? entry + slDist * rr : Math.max(entry - slDist * rr, 0.01)).toFixed(digits)
        );

    return { a, digits, entry, sl, tp1, rr, chosenRisk };
  };

  const handleQuickPaperTrade = (dir: 'BUY' | 'SELL', useLearnedParams = false) => {
    const order = buildPaperOrder(dir, useLearnedParams);
    if (!order) return;
    const { a, digits, entry, sl, tp1, rr, chosenRisk } = order;

    onOpenPaperTrade({
      symbol: a.symbol,
      direction: dir,
      entryPrice: entry,
      sl,
      tp1,
      riskPct: chosenRisk,
      digits,
      note: `${useLearnedParams ? '[AI TỰ HỌC] ' : ''}${a.verdict_label} (${
        a.score >= 0 ? '+' : ''
      }${a.score}đ, R:R 1:${rr}) • ${a.beginner_summary.headline}`,
      score: a.score,
      source: useLearnedParams ? 'AI_AUTO' : 'USER',
      mtfAligned: a.mtf_aligned,
      counterTrend: a.counter_trend,
      rsiAtEntry: a.indicators.rsi,
      htfBias: a.htf.bias,
    });
    setTradeToast(
      `Đã mở lệnh giả lập ${dir} ${a.symbol} (R:R 1:${rr}, rủi ro ${chosenRisk}%) vào nhật ký tự học!`
    );
    setTimeout(() => setTradeToast(''), 4500);
  };

  const filteredSymbols = allSymbols.filter((s) => s.category === activeCategory);
  const analysis = data?.analysis;
  // Ignore the tick while the previous symbol's analysis is still on screen
  const chartTick =
    !demoMode && analysis && liveTick && liveTick.symbol === analysis.symbol ? liveTick : null;
  const shownTick = (demoMode ? liveTick : chartTick) ?? analysis?.tick;
  const stateBadge = shownTick?.market_state ? MARKET_STATE_BADGE[shownTick.market_state] : null;

  const verdictBadgeClass = (verdict?: string) => {
    if (verdict === 'STRONG_BUY' || verdict === 'BUY')
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40';
    if (verdict === 'STRONG_SELL' || verdict === 'SELL')
      return 'bg-rose-500/15 text-rose-300 border-rose-500/40';
    return 'bg-amber-500/15 text-amber-300 border-amber-500/40';
  };

  const aiDecision = analysis
    ? evaluateSymbolDecision(analysis, symbolModel, selfLearning)
    : null;

  if (simple) {
    const order = buildPaperOrder('BUY');
    const lossUsd = order ? Math.max(10, (equity * order.chosenRisk) / 100) : 0;
    return (
      <SimpleMarketView
        symbol={symbol}
        categories={categories}
        symbols={allSymbols}
        activeCategory={activeCategory}
        onCategoryChange={setActiveCategory}
        onSymbolChange={onSymbolChange}
        analysis={analysis}
        tick={shownTick}
        chartTick={chartTick}
        chartSpan={chartSpan}
        onChartSpanChange={setChartSpan}
        todayAnalysis={todayAnalysis?.symbol === analysis?.symbol ? todayAnalysis : null}
        todayFailed={todayFailed}
        direction={liveDirection}
        nextOpen={shownTick?.next_open ? formatVnTime(shownTick.next_open).replace(/:\d{2}(?=\s|$)/, '') : ''}
        loading={loading}
        error={error}
        liveFailed={liveFailed}
        onRetry={() => loadAnalysis()}
        buyApproved={aiDecision?.action === 'APPROVE_BUY'}
        order={
          order && {
            entry: order.entry,
            sl: order.sl,
            tp1: order.tp1,
            lossUsd,
            gainUsd: (lossUsd * Math.abs(order.tp1 - order.entry)) / Math.abs(order.entry - order.sl),
          }
        }
        equity={equity}
        onPracticeBuy={() => {
          handleQuickPaperTrade('BUY');
          setBoughtSymbol(symbol);
        }}
        bought={boughtSymbol === symbol}
        onGoToPaper={onGoToPaper}
        updatedAt={formatVnTime(shownTick?.time)}
      />
    );
  }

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
                placeholder="Tìm mã (vd: FPT.VN, AMD, BTCUSD)"
                className="w-52 rounded-lg border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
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
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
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

            <label className="flex items-center gap-1 text-slate-400">
              <span>Rủi ro %:</span>
              <input
                type="number"
                min="0.5"
                max="5"
                step="0.5"
                value={riskPct}
                onChange={(e) => setRiskPct(Number(e.target.value) || 1)}
                className="w-14 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-1 text-slate-300">
              <input type="checkbox" checked={showEmas} onChange={(e) => setShowEmas(e.target.checked)} className="accent-emerald-500" />
              EMA
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-slate-300">
              <input type="checkbox" checked={showLevels} onChange={(e) => setShowLevels(e.target.checked)} className="accent-emerald-500" />
              Sàn/Trần/SL-TP
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-slate-300">
              <input type="checkbox" checked={showTrendlines} onChange={(e) => setShowTrendlines(e.target.checked)} className="accent-emerald-500" />
              Trendline
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-slate-300">
              <input type="checkbox" checked={showMarkers} onChange={(e) => setShowMarkers(e.target.checked)} className="accent-emerald-500" />
              Đỉnh/Đáy &amp; MUA/BÁN
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-slate-300">
              <input type="checkbox" checked={showSubCharts} onChange={(e) => setShowSubCharts(e.target.checked)} className="accent-emerald-500" />
              RSI &amp; MACD
            </label>
            <label className="flex cursor-pointer items-center gap-1 text-amber-300">
              <input type="checkbox" checked={demoMode} onChange={(e) => setDemoMode(e.target.checked)} className="accent-amber-500" />
              Demo
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAutoLive((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                autoLive
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${autoLive ? 'animate-pulse text-emerald-400' : ''}`} />
              {autoLive ? 'Live 5s' : 'Live: Tắt'}
            </button>
            <button
              onClick={handleScanGroup}
              disabled={scanning}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
            >
              {scanning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Radar className="h-3.5 w-3.5" />}
              Quét nhóm
            </button>
            <button
              onClick={() => loadAnalysis()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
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
              📡 Kết quả quét nhanh nhóm ({scanItems.length} mã) — Nhấn vào mã để xem biểu đồ
            </h3>
            <button onClick={() => setScanItems(null)} className="text-xs text-slate-400 hover:text-white">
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
            Đang tải dữ liệu thị trường &amp; tính chỉ báo cho {symbol}...
          </div>
        </div>
      )}

      {analysis && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Chart + Line Decoder + Breakdown + Beginner Explanation */}
          <div className="space-y-5 lg:col-span-8">
            <CandlestickChart
              analysis={analysis}
              liveTick={autoLive ? chartTick : null}
              showEmas={showEmas}
              showLevels={showLevels}
              showTrendlines={showTrendlines}
              showMarkers={showMarkers}
              showSubCharts={showSubCharts}
            />

            {/* Beginner Summary + 4-Pillar Score Breakdown */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-emerald-400" />
                  <h3 className="text-base font-bold text-white">
                    Phân tích đa khung &amp; Giải thích dễ hiểu
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {stateBadge && (
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${stateBadge.cls}`}>
                      {stateBadge.text}
                    </span>
                  )}
                  <span className="rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-300">
                    {analysis.session.name}
                  </span>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-bold ${verdictBadgeClass(
                      analysis.verdict
                    )}`}
                  >
                    {analysis.verdict_label} ({analysis.score >= 0 ? '+' : ''}
                    {analysis.score} / 100đ)
                  </span>
                </div>
              </div>

              <p className="rounded-xl bg-slate-950/70 p-3.5 text-sm font-medium text-slate-100">
                {analysis.beginner_summary.headline}
              </p>

              {/* 4-Pillar Breakdown Bars */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {Object.entries(analysis.breakdown).map(([key, item]) => {
                  const pct = Math.min(100, Math.round((Math.abs(item.score) / item.max) * 100));
                  const positive = item.score >= 0;
                  return (
                    <div key={key} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{item.label}</span>
                        <span
                          className={`font-mono font-bold ${
                            item.score > 0
                              ? 'text-emerald-400'
                              : item.score < 0
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {item.score > 0 ? `+${item.score}` : item.score} / ±{item.max}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${positive ? 'bg-emerald-500' : 'bg-rose-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Plain-Vietnamese Steps */}
              <div className="space-y-2">
                {analysis.beginner_summary.steps.map((step, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-300">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[11px] font-bold text-emerald-400">
                      {idx + 1}
                    </span>
                    <span>{step}</span>
                  </div>
                ))}
              </div>

              {/* Detected Candle Patterns & Detailed Technical Reasons */}
              {analysis.reasons.length > 0 && (
                <div className="border-t border-slate-800 pt-4">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Chi tiết tín hiệu &amp; Mô hình nến phát hiện ({analysis.reasons.length})
                  </h4>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {analysis.reasons.map((r, i) => {
                      const text = typeof r === 'string' ? r : r.text;
                      const type = typeof r === 'string' ? 'neutral' : r.type || 'neutral';
                      const cls =
                        type === 'bullish'
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                          : type === 'bearish'
                            ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                            : type === 'warning'
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                              : 'border-slate-700 bg-slate-950 text-slate-300';
                      return (
                        <span key={i} className={`rounded-lg border px-2.5 py-1 text-[11px] ${cls}`}>
                          {text}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Technical Indicators Strip */}
              <div className="grid grid-cols-2 gap-2.5 border-t border-slate-800 pt-4 sm:grid-cols-4">
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Giá hiện tại</span>
                    {shownTick?.change_pct != null && (
                      <span className={shownTick.change_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {shownTick.change_pct >= 0 ? '+' : ''}
                        {shownTick.change_pct.toFixed(2)}%
                      </span>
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
                    {formatPrice(shownTick?.bid, analysis.tick.digits)}
                  </div>
                  {shownTick?.ext_price != null && (
                    <div className="font-mono text-[11px] text-amber-300">
                      Ngoài giờ: {formatPrice(shownTick.ext_price, analysis.tick.digits)}
                    </div>
                  )}
                  <div className="text-[10px] text-slate-400">
                    Khớp lúc {formatVnTime(shownTick?.time)} (giờ VN)
                    {shownTick?.delay_min ? ` • nguồn trễ ~${shownTick.delay_min} phút` : ''}
                  </div>
                  {liveFailed && (
                    <div className="text-[10px] text-rose-400">Mất kết nối giá live, đang thử lại...</div>
                  )}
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
                  <div className="mt-0.5 text-sm font-bold text-slate-100">{analysis.htf.bias_label}</div>
                </div>
                <div className="rounded-xl bg-slate-950/70 p-3">
                  <div className="text-[11px] text-slate-400">Biên độ ATR (14)</div>
                  <div className="mt-0.5 font-mono text-sm font-bold text-amber-300">
                    {formatPrice(analysis.indicators.atr, analysis.tick.digits)}
                  </div>
                </div>
              </div>
            </div>

            {/* Dedicated Per-Symbol AI Self-Learning Trainer right below the Chart */}
            <SymbolSelfLearnerCard
              symbol={analysis.symbol}
              entryTf={entryTf}
              trendTf={trendTf}
              demoMode={demoMode}
              model={symbolModel}
              onModelTrained={onModelTrained}
            />
          </div>

          {/* Right Column: Trade Plan + Per-Symbol AI Decision + AI Tutor */}
          <div className="space-y-5 lg:col-span-4">
            {/* Risk-Managed Plan & Per-Symbol Self-Learning Decision */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Briefcase className="h-4 w-4 text-sky-400" />
                  Quyết định AI Tự Học &amp; Lệnh Mẫu
                </h3>
                <span className="text-[11px] text-slate-400">
                  Rủi ro {aiDecision?.recommendedRiskPct ?? riskPct}%
                </span>
              </div>

              {/* Per-Symbol Self-Learning Decision Verdict */}
              {aiDecision && (
                <div
                  className={`mt-3 rounded-xl border p-3 text-xs ${
                    aiDecision.action === 'APPROVE_BUY'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100'
                      : aiDecision.action === 'APPROVE_SELL'
                        ? 'border-rose-500/40 bg-rose-500/10 text-rose-100'
                        : 'border-amber-500/35 bg-amber-500/10 text-amber-100'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    <Brain className="h-4 w-4 shrink-0" />
                    <span>{aiDecision.badge}</span>
                  </div>
                  <ul className="mt-1.5 space-y-1 text-[11px] opacity-90">
                    {aiDecision.reasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                  {!symbolModel && (
                    <p className="mt-2 border-t border-white/10 pt-1.5 text-[10px] text-purple-200">
                      💡 Kéo xuống khung <strong>AI Tự Học Chuyên Sâu Cho {analysis.symbol}</strong>{' '}
                      bên trái để huấn luyện bộ quy tắc riêng cho mã này trong 2 giây!
                    </p>
                  )}
                  {symbolModel && aiDecision.action !== 'WAIT' && (
                    <button
                      onClick={() =>
                        handleQuickPaperTrade(
                          aiDecision.action === 'APPROVE_BUY' ? 'BUY' : 'SELL',
                          true
                        )
                      }
                      className="mt-2.5 w-full rounded-lg bg-purple-500 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-purple-400"
                    >
                      <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" />
                      Mở lệnh giả lập theo AI Tự Học (R:R 1:{aiDecision.tpRr})
                    </button>
                  )}
                </div>
              )}

              {analysis.trade_plan.active ? (
                <div className="mt-3 space-y-2 text-xs">
                  <div className="flex justify-between rounded-lg bg-slate-950 p-2.5">
                    <span className="text-slate-400">Hướng ưu tiên</span>
                    <span
                      className={`font-bold ${
                        analysis.trade_plan.direction === 'BUY' ? 'text-emerald-400' : 'text-rose-400'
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
                  {analysis.trade_plan.tp2 && (
                    <div className="flex justify-between rounded-lg bg-slate-950 p-2.5">
                      <span className="text-emerald-300">Chốt lời TP2 (1:{analysis.trade_plan.rr2 ?? 2.5})</span>
                      <span className="font-mono font-semibold text-emerald-200">
                        {formatPrice(analysis.trade_plan.tp2, analysis.tick.digits)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-xs text-amber-200">
                  Hiện tại điểm tín hiệu đang ở vùng trung tính ({analysis.score}đ). Theo kỷ luật đầu
                  tư hợp lý, người mới nên <strong>đứng ngoài quan sát</strong>.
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
            </div>

            {/* AI Tutor Panel */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Bot className="h-4 w-4 text-emerald-400" />
                  Trợ Lý AI Phân Tích &amp; Tư Vấn
                </h3>
                <button
                  onClick={onOpenAIModal}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  <KeyRound className="h-3 w-3" />
                  {aiSettings.apiKey ? `${aiSettings.provider.toUpperCase()} Key` : 'Gắn Gemini / Claude'}
                </button>
              </div>

              <p className="mt-1.5 text-xs text-slate-400">
                Hỗ trợ <strong>Google Gemini, Claude, ChatGPT (OpenAI), Groq, DeepSeek</strong> hoặc
                chạy miễn phí 100% với AI Định lượng Nội bộ. Tự động đọc kèm kinh nghiệm tự học từ
                Sổ lệnh giả lập!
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
                  placeholder={`Hỏi AI về ${symbol} hoặc để trống để phân tích sâu...`}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                  Phân tích
                </button>
              </form>

              {aiError && <p className="mt-2 text-xs text-rose-400">{aiError}</p>}

              {aiRes && (
                <div className="mt-4 max-h-[420px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 text-xs leading-relaxed text-slate-200">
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
    </div>
  );
}
