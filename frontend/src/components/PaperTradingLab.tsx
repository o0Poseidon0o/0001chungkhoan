import { useEffect, useState } from 'react';
import {
  Bot,
  Brain,
  Briefcase,
  Loader2,
  Radio,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { getAutoPaperPlans, getBatchQuotes, reviewJournalWithAI } from '../api';
import { computePortfolioStats, formatPrice, type OpenTradeInput } from '../store/localStore';
import type {
  AIReportPayload,
  LocalAISettings,
  LocalPaperPortfolio,
  SelfLearningStats,
  TickData,
} from '../types';

interface Props {
  portfolio: LocalPaperPortfolio;
  selfLearning: SelfLearningStats;
  aiSettings: LocalAISettings;
  onOpenAIModal: () => void;
  onOpenPaperTrade: (params: OpenTradeInput) => void;
  onSyncQuotes: (quotes: Record<string, TickData>) => void;
  onCloseTrade: (id: string) => void;
  onReset: (initialBalance: number) => void;
  onSelectSymbol: (sym: string) => void;
}

export function PaperTradingLab({
  portfolio,
  selfLearning,
  aiSettings,
  onOpenAIModal,
  onOpenPaperTrade,
  onSyncQuotes,
  onCloseTrade,
  onReset,
  onSelectSymbol,
}: Props) {
  const [syncing, setSyncing] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [resetBalance, setResetBalance] = useState<number>(portfolio.initialBalance);

  // AI Auto-Simulate state
  const [autoCategory, setAutoCategory] = useState('vn_stocks');
  const [autoEntryTf, setAutoEntryTf] = useState('H4');
  const [autoTrendTf, setAutoTrendTf] = useState('D1');
  const [autoMaxTrades, setAutoMaxTrades] = useState(3);
  const [useSelfLearningFilter, setUseSelfLearningFilter] = useState(true);
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoStatus, setAutoStatus] = useState('');

  // AI Self-Learning Journal Review state
  const [reviewing, setReviewing] = useState(false);
  const [reviewReport, setReviewReport] = useState<AIReportPayload | null>(null);

  const stats = computePortfolioStats(portfolio);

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

  const handleAIAutoSimulate = async () => {
    setAutoRunning(true);
    setAutoStatus('');
    try {
      const openSymbols = portfolio.trades
        .filter((t) => t.status === 'OPEN')
        .map((t) => t.symbol.toUpperCase());

      const minScore = useSelfLearningFilter ? selfLearning.recommendedMinScore : 30;
      const requireMtf = useSelfLearningFilter ? selfLearning.recommendRequireMtfAligned : false;
      const riskPct = useSelfLearningFilter ? selfLearning.recommendedRiskPct : 1.5;

      const res = await getAutoPaperPlans({
        category: autoCategory,
        entry_tf: autoEntryTf,
        trend_tf: autoTrendTf,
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
          }). Bạn có thể thử nhóm thị trường khác hoặc tắt bộ lọc nâng cao.`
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
        `✅ AI đã quét ${res.scanned_count} mã, chọn lọc và tự mở ${res.plans.length} lệnh giả lập tốt nhất (${res.plans
          .map((p) => `${p.symbol} ${p.direction}`)
          .join(', ')}). Hệ thống sẽ tự theo dõi ĐÚNG/SAI để tự học!`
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
      const summary =
        selfLearning.promptSummary ||
        `Hiện có ${stats.openCount} lệnh đang mở, chưa có lệnh đóng. Tổng tài sản $${stats.equity}, lời/lỗ tạm tính $${stats.floatingPnl}.`;
      const res = await reviewJournalWithAI(summary, aiSettings);
      setReviewReport(res.ai);
    } finally {
      setReviewing(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Portfolio Summary Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <Briefcase className="h-5 w-5 text-emerald-400" />
              Sổ Lệnh Giả Lập &amp; Vòng Lặp AI Tự Học (Tiền Ảo)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Cho AI tự quét và giả lập mua/bán trên thị trường thật, tự theo dõi dự báo ĐÚNG (chạm
              TP1) hay SAI (chạm SL) rồi tự rút kinh nghiệm điều chỉnh bộ lọc cho các quyết định sau!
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
            <div className="text-[11px] text-slate-400">Độ chính xác dự báo</div>
            <div className="mt-1 font-mono text-lg font-bold text-sky-400">
              {stats.winRate}% ({stats.wins}/{stats.closedCount})
            </div>
          </div>
        </div>
      </div>

      {/* AI Auto-Simulate + AI Self-Learning Engine Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* AI Auto-Simulate Control */}
        <div className="rounded-2xl border border-sky-500/30 bg-slate-900/85 p-5 lg:col-span-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
            <Bot className="h-5 w-5" />
            AI Tự Quét Thị Trường &amp; Mở Lệnh Giả Lập
          </div>
          <p className="text-xs text-slate-400">
            AI sẽ quét song song cả nhóm mã, chọn ra các tín hiệu có điểm cao nhất, tự đặt Entry / SL
            / TP1 và ghi nhận kết quả thắng thua để tự học.
          </p>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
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
                <option value="live_247">₿ Crypto &amp; Vàng 24/7 (Chạy 24/7)</option>
                <option value="commodities">🥇 Vàng &amp; Hàng hóa</option>
                <option value="forex">💱 Forex</option>
                <option value="indices">📈 Chỉ số &amp; USD</option>
              </select>
            </label>

            <label className="text-slate-400">
              Khung thời gian
              <select
                value={`${autoEntryTf}|${autoTrendTf}`}
                onChange={(e) => {
                  const [et, tt] = e.target.value.split('|');
                  setAutoEntryTf(et);
                  setAutoTrendTf(tt);
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
              >
                <option value="H4|D1">Cổ phiếu (H4 / D1)</option>
                <option value="H1|H4">Trung hạn (H1 / H4)</option>
                <option value="M15|H1">Nhanh (M15 / H1)</option>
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
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              />
            </label>

            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-emerald-300">
                <input
                  type="checkbox"
                  checked={useSelfLearningFilter}
                  onChange={(e) => setUseSelfLearningFilter(e.target.checked)}
                  className="accent-emerald-500"
                />
                Áp dụng bộ lọc AI Tự Học
              </label>
            </div>
          </div>

          <button
            onClick={handleAIAutoSimulate}
            disabled={autoRunning}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
          >
            {autoRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {autoRunning ? 'AI đang quét & phân tích...' : '🤖 AI Tự Quét & Mở Lệnh Giả Lập Ngay'}
          </button>

          {autoStatus && (
            <p className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200">
              {autoStatus}
            </p>
          )}
        </div>

        {/* AI Self-Learning Dashboard */}
        <div className="rounded-2xl border border-purple-500/30 bg-slate-900/85 p-5 lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-purple-300">
              <Brain className="h-5 w-5" />
              Bộ Não Tự Học &amp; Hiệu Chỉnh Quyết Định AI
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={onOpenAIModal}
                className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
              >
                {aiSettings.apiKey ? `AI: ${aiSettings.provider.toUpperCase()}` : 'Gắn Gemini / Claude'}
              </button>
              <button
                onClick={handleReviewJournal}
                disabled={reviewing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-purple-400 disabled:opacity-50"
              >
                {reviewing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Brain className="h-3.5 w-3.5" />}
                AI Đánh giá &amp; Rút kinh nghiệm
              </button>
            </div>
          </div>

          {/* Learning Stats Breakdown */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400">Thuận xu hướng lớn</div>
              <div className="mt-0.5 font-mono font-bold text-emerald-400">
                {selfLearning.alignedWinRate !== null
                  ? `${selfLearning.alignedWinRate}% (${selfLearning.alignedCount})`
                  : 'Chưa có mẫu'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400">Ngược / Lệch pha</div>
              <div className="mt-0.5 font-mono font-bold text-amber-300">
                {selfLearning.counterWinRate !== null
                  ? `${selfLearning.counterWinRate}% (${selfLearning.counterCount})`
                  : 'Chưa có mẫu'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
              <div className="text-[10px] text-slate-400">Tín hiệu mạnh (≥50đ)</div>
              <div className="mt-0.5 font-mono font-bold text-sky-400">
                {selfLearning.highScoreWinRate !== null
                  ? `${selfLearning.highScoreWinRate}% (${selfLearning.highScoreCount})`
                  : 'Chưa có mẫu'}
              </div>
            </div>
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-2.5">
              <div className="text-[10px] text-purple-200">Bộ lọc AI tự điều chỉnh</div>
              <div className="mt-0.5 font-mono font-bold text-purple-300">
                ≥{selfLearning.recommendedMinScore}đ • {selfLearning.recommendedRiskPct}%
              </div>
            </div>
          </div>

          {/* Auto-extracted Lessons */}
          <div className="space-y-1.5">
            {selfLearning.lessons.map((lesson, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-200"
              >
                💡 {lesson}
              </div>
            ))}
          </div>

          {reviewReport && (
            <div className="max-h-64 overflow-y-auto rounded-xl border border-purple-500/30 bg-slate-950/90 p-3.5 text-xs leading-relaxed text-slate-200">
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

      {/* Trades Journal Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
        <div className="border-b border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">
            Nhật ký lệnh giả lập &amp; Kiểm chứng dự báo ({portfolio.trades.length} lệnh)
          </h3>
        </div>

        {portfolio.trades.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Chưa có lệnh nào. Bấm{' '}
            <strong className="text-sky-300">🤖 AI Tự Quét &amp; Mở Lệnh Giả Lập Ngay</strong> ở
            trên để AI tự chạy thực nghiệm và tự học ngay lập tức!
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
                {portfolio.trades.map((tr) => (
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
                          {tr.source === 'AI_AUTO' ? 'AI AUTO' : 'TỰ MỞ'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {tr.openedAt}
                        {tr.mtfAligned !== undefined && (
                          <span> • {tr.mtfAligned ? 'Đồng pha 2 khung' : 'Lệch pha'}</span>
                        )}
                      </div>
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
