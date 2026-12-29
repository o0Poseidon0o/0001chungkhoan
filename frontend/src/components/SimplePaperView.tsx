import { RefreshCw } from 'lucide-react';
import { formatPrice, type computePortfolioStats } from '../store/localStore';
import type { LocalPaperPortfolio } from '../types';

interface Props {
  portfolio: LocalPaperPortfolio;
  stats: ReturnType<typeof computePortfolioStats>;
  syncing: boolean;
  onSync: () => void;
  onCloseTrade: (id: string) => void;
  onSelectSymbol: (sym: string) => void;
  onGoToMarket: () => void;
}

const signedUsd = (v: number) =>
  `${v >= 0 ? '+' : '-'}$${Math.abs(v).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
const tone = (v: number) => (v >= 0 ? 'text-emerald-300' : 'text-rose-300');

export function SimplePaperView({
  portfolio,
  stats,
  syncing,
  onSync,
  onCloseTrade,
  onSelectSymbol,
  onGoToMarket,
}: Props) {
  const open = portfolio.trades.filter((t) => t.status === 'OPEN');
  const closed = portfolio.trades.filter((t) => t.status !== 'OPEN');
  const total = stats.equity - portfolio.initialBalance;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="text-sm text-slate-300">Tiền ảo của bạn</div>
        <div className="mt-1 text-3xl font-bold text-white">
          ${stats.equity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
        </div>
        <p className={`mt-1 text-sm ${tone(total)}`}>
          {Math.abs(total) < 0.005
            ? 'Bằng lúc bắt đầu'
            : `${total > 0 ? 'Đang lời' : 'Đang lỗ'} ${signedUsd(total).slice(1)} so với lúc bắt đầu`}
        </p>
        <p className="mt-3 text-sm text-slate-300">Đây là tiền tập luyện, không phải tiền thật.</p>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-white">Đang giữ ({open.length})</h2>
          {open.length > 0 && (
            <button
              onClick={onSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-2 text-sm text-slate-100 hover:bg-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} /> Cập nhật giá
            </button>
          )}
        </div>

        {open.length === 0 && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center text-sm text-slate-200">
            <p>Bạn chưa giữ mã nào.</p>
            <button
              onClick={onGoToMarket}
              className="mt-3 rounded-xl bg-emerald-500 px-5 py-2.5 font-bold text-slate-950 hover:bg-emerald-400"
            >
              Chọn mã để mua thử
            </button>
          </div>
        )}

        {open.map((t) => (
          <div key={t.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <button
                  onClick={() => onSelectSymbol(t.symbol)}
                  className="text-base font-bold text-sky-300 hover:underline"
                >
                  {t.symbol}
                </button>
                <span className="ml-2 text-sm text-slate-300">
                  {t.direction === 'BUY' ? 'Mua: lời khi giá tăng' : 'Bán: lời khi giá giảm'}
                </span>
                <p className="mt-1 text-sm text-slate-300">
                  Giá vào {formatPrice(t.entryPrice, t.digits)}, hiện tại{' '}
                  <strong className="text-white">{formatPrice(t.currentPrice, t.digits)}</strong>
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Tự đóng khi giá chạm {formatPrice(t.sl, t.digits)} (cắt lỗ) hoặc{' '}
                  {formatPrice(t.tp1, t.digits)} (chốt lời)
                </p>
              </div>
              <div className="flex items-center gap-4">
                <div className={`text-lg font-bold ${tone(t.pnlUsd)}`}>{signedUsd(t.pnlUsd)}</div>
                <button
                  onClick={() => onCloseTrade(t.id)}
                  className="rounded-xl border border-slate-600 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Đóng lệnh
                </button>
              </div>
            </div>
          </div>
        ))}
      </section>

      {closed.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">Đã xong ({closed.length})</h2>
          <p className="text-sm text-slate-300">
            {stats.wins} trên {closed.length} lệnh có lời.
          </p>
          <ul className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900">
            {closed.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>
                  <strong className="text-white">{t.symbol}</strong>
                  <span className="ml-2 text-slate-400">{t.closedAt}</span>
                </span>
                <span className={`font-bold ${tone(t.pnlUsd)}`}>{signedUsd(t.pnlUsd)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
