import { useEffect, useRef, useState } from 'react';
import { createChart, ColorType, type UTCTimestamp } from 'lightweight-charts';
import { FlaskConical, Loader2, Play } from 'lucide-react';
import { runBacktestApi } from '../api';
import { formatPrice } from '../store/localStore';
import type { BacktestResponse } from '../types';

interface Props {
  defaultSymbol: string;
}

export function BacktestLab({ defaultSymbol }: Props) {
  const [symbol, setSymbol] = useState(defaultSymbol);
  const [entryTf, setEntryTf] = useState('H1');
  const [trendTf, setTrendTf] = useState('H4');
  const [balance, setBalance] = useState(10000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [minScore, setMinScore] = useState(30);
  const [tpRr, setTpRr] = useState(1.5);
  const [demo, setDemo] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<BacktestResponse | null>(null);

  const chartRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSymbol(defaultSymbol);
  }, [defaultSymbol]);

  const handleRun = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await runBacktestApi({
        symbol,
        entry_tf: entryTf,
        trend_tf: trendTf,
        balance,
        risk_pct: riskPct,
        min_score: minScore,
        tp_rr: tpRr,
        demo,
      });
      setRes(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi chạy kiểm chứng quá khứ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const el = chartRef.current;
    if (!el || !res || !res.equity_curve.length) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f172a' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      width: el.clientWidth,
      height: 260,
    });

    const isProfit = res.summary.net_pnl >= 0;
    const area = chart.addAreaSeries({
      lineColor: isProfit ? '#10b981' : '#f43f5e',
      topColor: isProfit ? 'rgba(16, 185, 129, 0.35)' : 'rgba(244, 63, 94, 0.35)',
      bottomColor: 'rgba(15, 23, 42, 0.0)',
      lineWidth: 2,
    });

    // Ensure strictly ascending unique timestamps
    const seen = new Set<number>();
    const points = res.equity_curve
      .filter((p) => {
        if (seen.has(p.time)) return false;
        seen.add(p.time);
        return true;
      })
      .sort((a, b) => a.time - b.time)
      .map((p) => ({ time: p.time as UTCTimestamp, value: p.value }));

    area.setData(points);
    chart.timeScale().fitContent();

    const onResize = () => {
      if (chartRef.current) chart.applyOptions({ width: chartRef.current.clientWidth });
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      chart.remove();
    };
  }, [res]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-5 w-5 text-sky-400" />
          <h2 className="text-xl font-bold text-white">
            Phòng Kiểm Chứng Quá Khứ (Causal Backtest)
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Mô phỏng chiến lược đa khung thời gian trên dữ liệu lịch sử (không nhìn trước tương lai)
          để hiểu rõ xác suất thắng/thua và sức mạnh của tỷ lệ R:R + Cắt lỗ cố định.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <label className="text-xs text-slate-400">
            Mã cổ phiếu / Tài sản
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            />
          </label>
          <label className="text-xs text-slate-400">
            Khung vào lệnh
            <select
              value={entryTf}
              onChange={(e) => setEntryTf(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              <option value="M15">M15</option>
              <option value="H1">H1</option>
              <option value="H4">H4</option>
              <option value="D1">D1</option>
            </select>
          </label>
          <label className="text-xs text-slate-400">
            Khung xu hướng
            <select
              value={trendTf}
              onChange={(e) => setTrendTf(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
              <option value="H1">H1</option>
              <option value="H4">H4</option>
              <option value="D1">D1</option>
            </select>
          </label>
          <label className="text-xs text-slate-400">
            Vốn ban đầu ($)
            <input
              type="number"
              value={balance}
              onChange={(e) => setBalance(Number(e.target.value) || 10000)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            />
          </label>
          <label className="text-xs text-slate-400">
            Rủi ro / lệnh (%)
            <input
              type="number"
              step="0.5"
              value={riskPct}
              onChange={(e) => setRiskPct(Number(e.target.value) || 1)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            />
          </label>
          <label className="text-xs text-slate-400">
            Ngưỡng điểm (≥)
            <input
              type="number"
              value={minScore}
              onChange={(e) => setMinScore(Number(e.target.value) || 30)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            />
          </label>
          <label className="text-xs text-slate-400">
            Chốt lời (R:R)
            <input
              type="number"
              step="0.5"
              value={tpRr}
              onChange={(e) => setTpRr(Number(e.target.value) || 1.5)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            onClick={handleRun}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            Chạy kiểm chứng Backtest
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-amber-300">
            <input
              type="checkbox"
              checked={demo}
              onChange={(e) => setDemo(e.target.checked)}
              className="accent-amber-500"
            />
            Dùng dữ liệu Demo mô phỏng
          </label>
        </div>

        {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
      </div>

      {res && (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">Lời / Lỗ ròng</div>
              <div
                className={`mt-1 font-mono text-lg font-bold ${
                  res.summary.net_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {res.summary.net_pnl >= 0 ? '+' : ''}${res.summary.net_pnl.toFixed(2)} (
                {res.summary.net_pnl_pct >= 0 ? '+' : ''}
                {res.summary.net_pnl_pct}%)
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">Tỷ lệ thắng (Win Rate)</div>
              <div className="mt-1 font-mono text-lg font-bold text-sky-400">
                {res.summary.win_rate}% ({res.summary.wins}/{res.summary.closed_trades})
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">Profit Factor</div>
              <div className="mt-1 font-mono text-lg font-bold text-white">
                {res.summary.profit_factor}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">Sụt giảm tối đa (Max DD)</div>
              <div className="mt-1 font-mono text-lg font-bold text-amber-400">
                -{res.summary.max_drawdown_pct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="text-[11px] text-slate-400">Đánh giá tổng quan</div>
              <div className="mt-1 text-sm font-bold text-emerald-300">
                {res.auto_analysis.grade}
              </div>
            </div>
          </div>

          {/* Equity Curve & Insights */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 lg:col-span-7">
              <h3 className="mb-2 text-sm font-bold text-white">
                Đường cong tăng trưởng vốn (Equity Curve) — {res.symbol}
              </h3>
              <div ref={chartRef} className="w-full" />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 lg:col-span-5">
              <h3 className="text-sm font-bold text-white">Nhận xét & Bài học rút ra</h3>
              <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-300">
                {res.auto_analysis.insights.map((line, i) => (
                  <li key={i} className="rounded-lg bg-slate-950/70 p-2.5">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Trades List */}
          <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/80">
            <div className="border-b border-slate-800 px-5 py-3 text-sm font-bold text-white">
              Chi tiết các lệnh trong lịch sử ({res.trades.length} lệnh)
            </div>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-950 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">#</th>
                    <th className="px-4 py-2.5">Chiều</th>
                    <th className="px-4 py-2.5">Thời gian vào → ra</th>
                    <th className="px-4 py-2.5">Entry / SL / TP</th>
                    <th className="px-4 py-2.5">Kết quả</th>
                    <th className="px-4 py-2.5 text-right">Lời / Lỗ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {res.trades.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 text-slate-400">{t.id}</td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            t.direction === 'BUY'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {t.direction}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-[11px] text-slate-300">
                        {t.entry_time_vn} → {t.exit_time_vn}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-300">
                        {formatPrice(t.entry, res.digits)} /{' '}
                        <span className="text-rose-400">{formatPrice(t.sl, res.digits)}</span> /{' '}
                        <span className="text-emerald-400">{formatPrice(t.tp, res.digits)}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            t.outcome === 'WIN'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {t.outcome} ({t.pnl_r >= 0 ? '+' : ''}
                          {t.pnl_r}R)
                        </span>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-mono font-bold ${
                          t.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {t.pnl >= 0 ? '+' : ''}${t.pnl.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
