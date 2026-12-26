import { useEffect, useState } from 'react';
import { Briefcase, Radio, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { getBatchQuotes } from '../api';
import { computePortfolioStats, formatPrice } from '../store/localStore';
import type { LocalPaperPortfolio, TickData } from '../types';

interface Props {
  portfolio: LocalPaperPortfolio;
  onSyncQuotes: (quotes: Record<string, TickData>) => void;
  onCloseTrade: (id: string) => void;
  onReset: (initialBalance: number) => void;
  onSelectSymbol: (sym: string) => void;
}

export function PaperTradingLab({
  portfolio,
  onSyncQuotes,
  onCloseTrade,
  onReset,
  onSelectSymbol,
}: Props) {
  const [syncing, setSyncing] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [resetBalance, setResetBalance] = useState<number>(portfolio.initialBalance);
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

  return (
    <div className="space-y-6">
      {/* Header & Summary */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-white">
              <Briefcase className="h-5 w-5 text-emerald-400" />
              Sổ Lệnh Giả Lập Đầu Tư (Tiền Ảo — Lưu trên trình duyệt)
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Thực hành vào lệnh với kỷ luật Cắt lỗ (SL) & Chốt lời (TP) mà không lo mất tiền thật.
              Dữ liệu hoàn toàn riêng tư trên trình duyệt của bạn.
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
              Cập nhật giá Live ({stats.openCount} lệnh mở)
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
                Reset vốn
              </button>
            </div>
          </div>
        </div>

        {/* Metrics */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Tổng tài sản (Equity)</div>
            <div className="mt-1 font-mono text-lg font-bold text-white">
              ${stats.equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Hiệu suất tổng</div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${
                stats.totalReturnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {stats.totalReturnPct >= 0 ? '+' : ''}
              {stats.totalReturnPct}%
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Lời/Lỗ đang chạy</div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${
                stats.floatingPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {stats.floatingPnl >= 0 ? '+' : ''}${stats.floatingPnl.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Lời/Lỗ đã chốt</div>
            <div
              className={`mt-1 font-mono text-lg font-bold ${
                stats.realizedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {stats.realizedPnl >= 0 ? '+' : ''}${stats.realizedPnl.toFixed(2)}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] text-slate-400">Tỷ lệ thắng (Win Rate)</div>
            <div className="mt-1 font-mono text-lg font-bold text-sky-400">
              {stats.winRate}% ({stats.wins}/{stats.closedCount})
            </div>
          </div>
        </div>
      </div>

      {/* Trades Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
        <div className="border-b border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">
            Nhật ký lệnh giả lập ({portfolio.trades.length} lệnh)
          </h3>
        </div>

        {portfolio.trades.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            Bạn chưa mở lệnh giả lập nào. Hãy sang tab{' '}
            <strong className="text-emerald-300">Biểu Đồ & AI Phân Tích</strong>, chọn một mã cổ
            phiếu (ví dụ <code className="text-sky-300">FPT.VN</code> hoặc{' '}
            <code className="text-sky-300">NVDA</code>) rồi bấm{' '}
            <strong>Giả lập MUA / BÁN</strong> để bắt đầu luyện tập!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/70 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Mã / Chiều</th>
                  <th className="px-4 py-3">Giá vào</th>
                  <th className="px-4 py-3">Hiện tại</th>
                  <th className="px-4 py-3">SL / TP1</th>
                  <th className="px-4 py-3">Lời / Lỗ ($)</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Nhật ký lý do</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {portfolio.trades.map((tr) => (
                  <tr key={tr.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <button
                        onClick={() => onSelectSymbol(tr.symbol)}
                        className="font-bold text-sky-300 hover:underline"
                      >
                        {tr.symbol}
                      </button>
                      <span
                        className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          tr.direction === 'BUY'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {tr.direction}
                      </span>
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
                          ? 'ĐANG MỞ'
                          : tr.status === 'WIN'
                            ? 'ĐÃ CHỐT LỜI'
                            : 'ĐÃ CẮT LỖ'}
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
                          Đóng lệnh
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
