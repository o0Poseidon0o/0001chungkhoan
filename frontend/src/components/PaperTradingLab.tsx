import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Brain,
  Briefcase,
  Globe,
  Loader2,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import { getAnalysis, getAutoPaperPlans, getBatchQuotes, reviewJournalWithAI } from '../api';
import {
  computePortfolioStats,
  computeSelfLearningStats,
  evaluateSymbolDecision,
  formatPrice,
  type OpenTradeInput,
} from '../store/localStore';
import { SimplePaperView } from './SimplePaperView';
import { SymbolSelfLearnerCard } from './SymbolSelfLearnerCard';
import type {
  AIReportPayload,
  LocalAISettings,
  LocalPaperPortfolio,
  SymbolLearnedModel,
  TickData,
} from '../types';

interface Props {
  simple: boolean;
  onGoToMarket: () => void;
  activeSymbol: string;
  onActiveSymbolChange: (sym: string) => void;
  symbolModels: Record<string, SymbolLearnedModel>;
  onModelTrained: (model: SymbolLearnedModel) => void;
  portfolio: LocalPaperPortfolio;
  aiSettings: LocalAISettings;
  onOpenAIModal: () => void;
  onOpenPaperTrade: (params: OpenTradeInput) => void;
  onSyncQuotes: (quotes: Record<string, TickData>) => void;
  onCloseTrade: (id: string) => void;
  onReset: (initialBalance: number) => void;
  onSelectSymbol: (sym: string) => void;
}

const POPULAR_FOCUS_SYMBOLS = ['FPT.VN', 'VCB.VN', 'HPG.VN', 'MWG.VN', 'NVDA', 'AAPL', 'XAUUSD', 'BTCUSD'];

export function PaperTradingLab({
  simple,
  onGoToMarket,
  activeSymbol,
  onActiveSymbolChange,
  symbolModels,
  onModelTrained,
  portfolio,
  aiSettings,
  onOpenAIModal,
  onOpenPaperTrade,
  onSyncQuotes,
  onCloseTrade,
  onReset,
  onSelectSymbol,
}: Props) {
  const [mode, setMode] = useState<'single' | 'group'>('single');
  const [symbolInput, setSymbolInput] = useState(activeSymbol);
  const [entryTf, setEntryTf] = useState('H4');
  const [trendTf, setTrendTf] = useState('D1');

  const [syncing, setSyncing] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [resetBalance, setResetBalance] = useState<number>(portfolio.initialBalance);
  const [filterOnlyActiveSymbol, setFilterOnlyActiveSymbol] = useState<boolean>(false);

  // Single-symbol live simulation trigger
  const [singleRunning, setSingleRunning] = useState(false);
  const [singleStatus, setSingleStatus] = useState('');

  // Group auto-simulate state
  const [autoCategory, setAutoCategory] = useState('vn_stocks');
  const [autoMaxTrades, setAutoMaxTrades] = useState(3);
  const [useSelfLearningFilter, setUseSelfLearningFilter] = useState(true);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoStatus, setAutoStatus] = useState('');

  // AI Self-Learning Journal Review state
  const [reviewing, setReviewing] = useState(false);
  const [reviewReport, setReviewReport] = useState<AIReportPayload | null>(null);

  useEffect(() => {
    setSymbolInput(activeSymbol);
  }, [activeSymbol]);

  const activeModel = symbolModels[activeSymbol.toUpperCase()] ?? null;
  const stats = useMemo(() => computePortfolioStats(portfolio), [portfolio]);
  const singleLearning = useMemo(
    () => computeSelfLearningStats(portfolio, activeSymbol, activeModel),
    [portfolio, activeSymbol, activeModel]
  );
  const globalLearning = useMemo(() => computeSelfLearningStats(portfolio), [portfolio]);

  const handleSync = async () => {
    const openSyms = Array.from(
      new Set(portfolio.trades.filter((t) => t.status === 'OPEN').map((t) => t.symbol.toUpperCase()))
    );
    if (!openSyms.length) return;
    setSyncing(true);
    try {
      const quotes = await getBatchQuotes(openSyms);
      onSyncQuotes(quotes);
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (!autoSync || stats.openCount === 0) return;
    const timer = window.setInterval(() => {
      handleSync();
    }, 10000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSync, stats.openCount]);

  // Execute a focused single-symbol AI decision trade on live data
  const handleRunSingleSymbolAITrade = async (forceOpenIfWait = false) => {
    setSingleRunning(true);
    setSingleStatus('');
    try {
      const res = await getAnalysis({
        symbol: activeSymbol,
        entry_tf: entryTf,
        trend_tf: trendTf,
        balance: Math.max(stats.equity, 100),
        risk_pct: activeModel?.learned_rules.recommended_risk_pct ?? 1.5,
      });
      if (!res.analysis) {
        setSingleStatus(`Không tải được dữ liệu phân tích cho ${activeSymbol}.`);
        return;
      }
      const a = res.analysis;
      const decision = evaluateSymbolDecision(a, activeModel, singleLearning);

      if (decision.action === 'WAIT' && !forceOpenIfWait) {
        setSingleStatus(
          `⛔ AI Tự Học khuyên ĐỨNG NGOÀI với ${a.symbol} lúc này: ${decision.reasons.join(' ')}`
        );
        return;
      }

      const dir: 'BUY' | 'SELL' =
        decision.action === 'APPROVE_BUY'
          ? 'BUY'
          : decision.action === 'APPROVE_SELL'
            ? 'SELL'
            : a.score >= 0
              ? 'BUY'
              : 'SELL';

      onOpenPaperTrade({
        symbol: a.symbol,
        direction: dir,
        entryPrice: decision.suggestedEntry ?? (dir === 'BUY' ? a.tick.ask : a.tick.bid),
        sl: decision.suggestedSl ?? a.tick.bid * 0.97,
        tp1: decision.suggestedTp1 ?? a.tick.bid * 1.05,
        riskPct: decision.recommendedRiskPct,
        digits: a.tick.digits ?? 2,
        note: `[AI 1 MÃ • ${entryTf}/${trendTf}] ${decision.badge} • Điểm ${a.score >= 0 ? '+' : ''}${a.score} • ${a.beginner_summary.headline}`,
        score: a.score,
        source: 'AI_AUTO',
        mtfAligned: a.mtf_aligned,
        counterTrend: a.counter_trend,
        rsiAtEntry: a.indicators.rsi,
        htfBias: a.htf.bias,
      });

      setSingleStatus(
        `✅ Đã mở lệnh giả lập ${dir} ${a.symbol} theo đúng hồ sơ AI tự học (R:R 1:${decision.tpRr}, rủi ro ${decision.recommendedRiskPct}%). Giá sẽ tự theo dõi live để kiểm chứng ĐÚNG/SAI!`
      );
    } catch (err) {
      setSingleStatus(
        `⚠️ Lỗi kiểm tra ${activeSymbol}: ${err instanceof Error ? err.message : 'Lỗi mạng'}`
      );
    } finally {
      setSingleRunning(false);
    }
  };

  const handleAIAutoSimulateGroup = async () => {
    setAutoRunning(true);
    setAutoStatus('');
    try {
      const openSymbols = portfolio.trades
        .filter((t) => t.status === 'OPEN')
        .map((t) => t.symbol.toUpperCase());

      const minScore = useSelfLearningFilter ? globalLearning.recommendedMinScore : 30;
      const requireMtf = useSelfLearningFilter ? globalLearning.recommendRequireMtfAligned : false;
      const riskPct = useSelfLearningFilter ? globalLearning.recommendedRiskPct : 1.5;

      const res = await getAutoPaperPlans({
        category: autoCategory,
        entry_tf: entryTf,
        trend_tf: trendTf,
        max_trades: autoMaxTrades,
        min_score: minScore,
        require_mtf_aligned: requireMtf,
        exclude_symbols: openSymbols,
        risk_pct: riskPct,
        balance: Math.max(stats.equity, 100),
      });

      if (!res.plans.length) {
        setAutoStatus(
          `AI đã quét ${res.scanned_count} mã nhưng chưa có mã nào đạt bộ lọc (≥${minScore}đ${
            requireMtf ? ' + đồng pha 2 khung' : ''
          }).`
        );
        return;
      }

      res.plans.forEach((p) => {
        onOpenPaperTrade({
          symbol: p.symbol,
          direction: p.direction,
          entryPrice: p.entry,
          sl: p.sl,
          tp1: p.tp1,
          riskPct,
          digits: p.digits,
          note: `[AI AUTO • ${p.entry_tf}/${p.trend_tf}] ${p.verdict_label} (${
            p.score >= 0 ? '+' : ''
          }${p.score}đ) • ${p.headline}`,
          score: p.score,
          source: 'AI_AUTO',
          mtfAligned: p.mtf_aligned,
          counterTrend: p.counter_trend,
          rsiAtEntry: p.rsi,
          htfBias: p.htf_bias,
        });
      });

      setAutoStatus(
        `✅ AI đã quét ${res.scanned_count} mã và mở ${res.plans.length} lệnh giả lập (${res.plans
          .map((p) => `${p.symbol} ${p.direction}`)
          .join(', ')}).`
      );
    } catch (err) {
      setAutoStatus(
        `⚠️ Không chạy được AI Tự Quét: ${err instanceof Error ? err.message : 'Lỗi mạng'}`
      );
    } finally {
      setAutoRunning(false);
    }
  };

  const handleReviewJournal = async () => {
    setReviewing(true);
    try {
      const targetLearning = mode === 'single' ? singleLearning : globalLearning;
      const summary =
        targetLearning.promptSummary ||
        `Đang theo dõi mã ${activeSymbol}. Hiện có ${stats.openCount} lệnh đang mở, tổng tài sản $${stats.equity}.`;
      const res = await reviewJournalWithAI(summary, aiSettings);
      setReviewReport(res.ai);
    } finally {
      setReviewing(false);
    }
  };

  const displayedTrades = filterOnlyActiveSymbol
    ? portfolio.trades.filter((t) => t.symbol.toUpperCase() === activeSymbol.toUpperCase())
    : portfolio.trades;

  const trainedSymbolsList = Object.keys(symbolModels);

  if (simple) {
    return (
      <SimplePaperView
        portfolio={portfolio}
        stats={stats}
        syncing={syncing}
        onSync={handleSync}
        onCloseTrade={onCloseTrade}
        onSelectSymbol={onSelectSymbol}
        onGoToMarket={onGoToMarket}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Portfolio Summary */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <Briefcase className="h-5 w-5 text-emerald-400" />
              Sổ Lệnh Giả Lập &amp; Phòng Huấn Luyện AI Tự Học
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Hỗ trợ chuyên sâu cho người chỉ theo dõi <strong>1 mã duy nhất</strong> (tự huấn luyện
              70% lịch sử → kiểm chứng mù 30% dữ liệu mới → ra quyết định riêng cho mã đó) hoặc quét
              cả nhóm thị trường.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setAutoSync((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                autoSync
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-950 text-slate-400'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${autoSync && stats.openCount > 0 ? 'animate-pulse text-emerald-400' : ''}`} />
              {autoSync ? 'Auto Live 10s' : 'Auto: Tắt'}
            </button>

            <button
              onClick={handleSync}
              disabled={syncing || stats.openCount === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Cập nhật Live ({stats.openCount})
            </button>

            <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
              <input
                type="number"
                value={resetBalance}
                onChange={(e) => setResetBalance(Number(e.target.value) || 10000)}
                className="w-24 bg-transparent px-2 text-xs text-white focus:outline-none"
              />
              <button
                onClick={() => onReset(Math.max(100, resetBalance))}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            </div>
          </div>
        </div>

        {/* Portfolio KPIs */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Tổng tài sản (Equity)</div>
            <div className="mt-1 font-mono text-lg font-bold text-white">
              ${stats.equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Hiệu suất tổng</div>
            <div className={`mt-1 font-mono text-lg font-bold ${stats.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {stats.totalReturnPct >= 0 ? '+' : ''}
              {stats.totalReturnPct}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Lời/Lỗ đang chạy</div>
            <div className={`mt-1 font-mono text-lg font-bold ${stats.floatingPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {stats.floatingPnl >= 0 ? '+' : ''}${stats.floatingPnl.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Lời/Lỗ đã chốt</div>
            <div className={`mt-1 font-mono text-lg font-bold ${stats.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {stats.realizedPnl >= 0 ? '+' : ''}${stats.realizedPnl.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Đã huấn luyện AI</div>
            <div className="mt-1 font-mono text-lg font-bold text-purple-300">
              {trainedSymbolsList.length} mã riêng
            </div>
          </div>
        </div>

        {/* Mode Switcher: Single-Symbol Focus vs Multi-Symbol Scanner */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setMode('single')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                mode === 'single'
                  ? 'bg-purple-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Target className="h-4 w-4" />
              Chế độ Tập Trung 1 Mã ({activeSymbol})
            </button>
            <button
              onClick={() => setMode('group')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                mode === 'group'
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Globe className="h-4 w-4" />
              Chế độ Quét Cả Nhóm Thị Trường
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400">Khung:</span>
            <select
              value={`${entryTf}|${trendTf}`}
              onChange={(e) => {
                const [et, tt] = e.target.value.split('|');
                setEntryTf(et);
                setTrendTf(tt);
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="H4|D1">Cổ phiếu (H4 / D1)</option>
              <option value="H1|H4">Trung hạn (H1 / H4)</option>
              <option value="M15|H1">Nhanh (M15 / H1)</option>
            </select>
          </div>
        </div>
      </div>

      {/* MODE 1: SINGLE-SYMBOL FOCUSED AI SELF-LEARNING */}
      {mode === 'single' && (
        <div className="space-y-5">
          {/* Focus Symbol Picker Bar */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-slate-400 mr-1">Chọn nhanh 1 mã:</span>
                {POPULAR_FOCUS_SYMBOLS.map((sym) => {
                  const trained = Boolean(symbolModels[sym]);
                  return (
                    <button
                      key={sym}
                      onClick={() => onActiveSymbolChange(sym)}
                      className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                        activeSymbol.toUpperCase() === sym
                          ? 'border-purple-400 bg-purple-500/20 font-bold text-purple-200'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {sym}
                      {trained && <span className="ml-1 text-[10px] text-emerald-400">✓AI</span>}
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (symbolInput.trim()) onActiveSymbolChange(symbolInput.trim().toUpperCase());
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={symbolInput}
                  onChange={(e) => setSymbolInput(e.target.value.toUpperCase())}
                  placeholder="Nhập mã bất kỳ (vd: SSI.VN)"
                  className="w-44 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  Chọn mã
                </button>
              </form>
            </div>
          </div>

          {/* Full Walk-Forward Per-Symbol Self-Learner Card */}
          <SymbolSelfLearnerCard
            symbol={activeSymbol}
            entryTf={entryTf}
            trendTf={trendTf}
            model={activeModel}
            onModelTrained={onModelTrained}
          />

          {/* Live Execution & AI Consultant for THAT 1 SYMBOL */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  Áp dụng bộ quy tắc AI vừa học vào giao dịch thực tế trên {activeSymbol}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Lệnh giả lập riêng trên {activeSymbol}:{' '}
                  <strong className="text-slate-200">{singleLearning.closedCount} lệnh đã đóng</strong>
                  {singleLearning.closedCount > 0 && (
                    <span>
                      {' '}
                      • Win Rate <strong className="text-emerald-400">{singleLearning.winRate}%</strong> •
                      PF <strong>{singleLearning.profitFactor}</strong>
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleRunSingleSymbolAITrade(false)}
                  disabled={singleRunning}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {singleRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Target className="h-3.5 w-3.5" />}
                  Kiểm tra &amp; Mở lệnh {activeSymbol} theo AI Tự Học
                </button>

                <button
                  onClick={handleReviewJournal}
                  disabled={reviewing}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-3.5 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/25 disabled:opacity-50"
                >
                  {reviewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Brain className="h-3.5 w-3.5" />}
                  Nhờ {aiSettings.apiKey ? aiSettings.provider.toUpperCase() : 'AI'} phân tích hồ sơ {activeSymbol}
                </button>

                <button
                  onClick={onOpenAIModal}
                  className="rounded-xl border border-slate-700 px-2.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Đổi API Key
                </button>
              </div>
            </div>

            {singleStatus && (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200">
                {singleStatus}
              </div>
            )}

            {reviewReport && (
              <div className="max-h-72 overflow-y-auto rounded-xl border border-purple-500/30 bg-slate-950/90 p-4 text-xs leading-relaxed text-slate-200">
                <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5 text-[11px] text-purple-300">
                  <span>{reviewReport.provider}</span>
                  <span>{reviewReport.generated_at_vn}</span>
                </div>
                {reviewReport.hint && (
                  <p className="mb-2 rounded bg-amber-500/10 p-2 text-[11px] text-amber-300">
                    {reviewReport.hint}
                  </p>
                )}
                <div className="whitespace-pre-wrap font-sans">{reviewReport.markdown}</div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODE 2: MULTI-SYMBOL GROUP AUTO-SCANNER */}
      {mode === 'group' && (
        <div className="rounded-2xl border border-sky-500/30 bg-slate-900/85 p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
            <Bot className="h-5 w-5" />
            AI Quét Cả Nhóm Thị Trường &amp; Mở Lệnh Giả Lập Hàng Loạt
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 text-xs">
            <label className="text-slate-400">
              Nhóm thị trường
              <select
                value={autoCategory}
                onChange={(e) => setAutoCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
              >
                <option value="vn_stocks">🇻🇳 Cổ phiếu Việt Nam</option>
                <option value="stocks">🏢 Cổ phiếu Mỹ</option>
                <option value="all_stocks">🇻🇳+🇺🇸 Cổ phiếu VN &amp; Mỹ</option>
                <option value="live_247">₿ Crypto &amp; Vàng 24/7</option>
                <option value="commodities">🥇 Vàng &amp; Hàng hóa</option>
                <option value="forex">💱 Forex</option>
                <option value="indices">📈 Chỉ số &amp; USD</option>
              </select>
            </label>

            <label className="text-slate-400">
              Số lệnh tối đa
              <input
                type="number"
                min="1"
                max="6"
                value={autoMaxTrades}
                onChange={(e) => setAutoMaxTrades(Math.max(1, Math.min(6, Number(e.target.value) || 3)))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
              />
            </label>

            <div className="flex items-end pb-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-emerald-300">
                <input
                  type="checkbox"
                  checked={useSelfLearningFilter}
                  onChange={(e) => setUseSelfLearningFilter(e.target.checked)}
                  className="accent-emerald-500"
                />
                Lọc tự học (≥{globalLearning.recommendedMinScore}đ)
              </label>
            </div>

            <div className="flex items-end">
              <button
                onClick={handleAIAutoSimulateGroup}
                disabled={autoRunning}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {autoRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Quét &amp; Mở Lệnh Nhóm
              </button>
            </div>
          </div>

          {autoStatus && (
            <p className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200">
              {autoStatus}
            </p>
          )}
        </div>
      )}

      {/* Trades Journal Table with Per-Symbol Filter */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">
            Nhật ký lệnh giả lập ({displayedTrades.length} lệnh)
          </h3>
          <div className="flex items-center gap-1.5 text-xs">
            <button
              onClick={() => setFilterOnlyActiveSymbol(false)}
              className={`rounded-lg px-2.5 py-1 ${
                !filterOnlyActiveSymbol
                  ? 'bg-emerald-500/20 font-semibold text-emerald-300'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              Tất cả mã ({portfolio.trades.length})
            </button>
            <button
              onClick={() => setFilterOnlyActiveSymbol(true)}
              className={`rounded-lg px-2.5 py-1 ${
                filterOnlyActiveSymbol
                  ? 'bg-purple-500/25 font-semibold text-purple-200'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              Chỉ xem {activeSymbol}
            </button>
          </div>
        </div>

        {displayedTrades.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Chưa có lệnh giả lập nào
            {filterOnlyActiveSymbol ? ` cho mã ${activeSymbol}` : ''}. Hãy bấm{' '}
            <strong className="text-purple-300">Huấn luyện AI cho {activeSymbol}</strong> rồi bấm{' '}
            <strong className="text-emerald-300">Kiểm tra &amp; Mở lệnh {activeSymbol}</strong> ở trên!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Mã / Nguồn</th>
                  <th className="px-4 py-3">Giá vào</th>
                  <th className="px-4 py-3">Hiện tại</th>
                  <th className="px-4 py-3">SL / TP1</th>
                  <th className="px-4 py-3">Lời / Lỗ ($)</th>
                  <th className="px-4 py-3">Kết quả</th>
                  <th className="px-4 py-3">Nhật ký phân tích</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {displayedTrades.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          onClick={() => onSelectSymbol(tr.symbol)}
                          className="font-bold text-sky-300 hover:underline"
                        >
                          {tr.symbol}
                        </button>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            tr.direction === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {tr.direction}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            tr.source === 'AI_AUTO'
                              ? 'bg-purple-500/20 text-purple-300'
                              : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {tr.source === 'AI_AUTO' ? 'AI' : 'TỰ MỞ'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">{tr.openedAt}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {formatPrice(tr.entryPrice, tr.digits)}
                    </td>
                    <td className="px-4 py-3 font-mono text-white">
                      {formatPrice(tr.currentPrice, tr.digits)}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px]">
                      <div className="text-rose-400">SL: {formatPrice(tr.sl, tr.digits)}</div>
                      <div className="text-emerald-400">TP: {formatPrice(tr.tp1, tr.digits)}</div>
                    </td>
                    <td
                      className={`px-4 py-3 font-mono font-bold ${
                        tr.pnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tr.pnlUsd >= 0 ? '+' : ''}${tr.pnlUsd.toFixed(2)}
                      <div className="text-[10px] font-normal text-slate-400">
                        ({tr.pnlPct >= 0 ? '+' : ''}
                        {tr.pnlPct}%)
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          tr.status === 'OPEN'
                            ? 'bg-sky-500/20 text-sky-300'
                            : tr.status === 'WIN'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tr.status === 'OPEN'
                          ? 'ĐANG CHẠY'
                          : tr.status === 'WIN'
                            ? 'ĐÚNG (LÃI)'
                            : 'SAI (CẮT LỖ)'}
                      </span>
                    </td>
                    <td className="max-w-xs px-4 py-3 text-[11px] text-slate-300">{tr.note}</td>
                    <td className="px-4 py-3 text-right">
                      {tr.status === 'OPEN' ? (
                        <button
                          onClick={() => onCloseTrade(tr.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-200 hover:border-rose-500/50 hover:text-rose-300"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Chốt lệnh
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-500">{tr.closedAt}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
