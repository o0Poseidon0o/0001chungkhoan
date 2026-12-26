import { useState } from 'react';
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldAlert,
  Sparkles,
  Target,
} from 'lucide-react';
import { trainSymbolAI } from '../api';
import { formatPrice } from '../store/localStore';
import type { SymbolLearnedModel } from '../types';

interface Props {
  symbol: string;
  entryTf: string;
  trendTf: string;
  demoMode?: boolean;
  model: SymbolLearnedModel | null | undefined;
  onModelTrained: (model: SymbolLearnedModel) => void;
  compact?: boolean;
}

export function SymbolSelfLearnerCard({
  symbol,
  entryTf,
  trendTf,
  demoMode = false,
  model,
  onModelTrained,
  compact = false,
}: Props) {
  const [directionPref, setDirectionPref] = useState<'auto' | 'BUY_ONLY' | 'BOTH'>('auto');
  const [training, setTraining] = useState(false);
  const [error, setError] = useState('');
  const [showDetails, setShowDetails] = useState(false);

  const handleTrain = async () => {
    setTraining(true);
    setError('');
    try {
      const trained = await trainSymbolAI({
        symbol,
        entry_tf: entryTf,
        trend_tf: trendTf,
        direction_pref: directionPref,
        demo: demoMode,
      });
      onModelTrained(trained);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể huấn luyện AI cho mã này.');
    } finally {
      setTraining(false);
    }
  };

  const verdictStyle =
    model?.verdict === 'VERIFIED_EDGE'
      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
      : model?.verdict === 'MODERATE'
        ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
        : 'border-amber-500/40 bg-amber-500/15 text-amber-300';

  const dirLabel = (mode: string) =>
    mode === 'BUY_ONLY'
      ? 'Chỉ MUA (Chuẩn VN)'
      : mode === 'SELL_ONLY'
        ? 'Chỉ BÁN'
        : 'Cả MUA & BÁN';

  return (
    <div className="rounded-2xl border border-purple-500/30 bg-slate-900/85 p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-purple-300">
            <Brain className="h-5 w-5" />
            AI Tự Học Chuyên Sâu Cho Riêng 1 Mã: <span className="text-white">{symbol}</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Tự chạy mô phỏng hàng chục bộ quy tắc trên <strong>70% lịch sử cũ</strong> của{' '}
            <strong>{symbol}</strong>, chọn bộ quy tắc tối ưu rồi <strong>kiểm chứng mù trên 30% dữ liệu mới nhất</strong>{' '}
            để đảm bảo không học vẹt (overfitting).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={directionPref}
            onChange={(e) => setDirectionPref(e.target.value as 'auto' | 'BUY_ONLY' | 'BOTH')}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
          >
            <option value="auto">Tự động theo loại sàn</option>
            <option value="BUY_ONLY">Chỉ chiều MUA (Cổ phiếu VN T+2.5)</option>
            <option value="BOTH">Thử cả 2 chiều MUA &amp; BÁN</option>
          </select>

          <button
            onClick={handleTrain}
            disabled={training}
            className="inline-flex items-center gap-1.5 rounded-xl bg-purple-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-purple-400 disabled:opacity-50"
          >
            {training ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {training
              ? `Đang tự học ${symbol}...`
              : model
                ? `Huấn luyện lại ${symbol}`
                : `Huấn luyện AI cho ${symbol}`}
          </button>
        </div>
      </div>

      {error && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-300">{error}</p>}

      {!model && !training && (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/60 p-4 text-xs text-slate-400">
          Bạn chỉ cần tập trung theo dõi đúng 1 mã <strong className="text-white">{symbol}</strong>?
          Bấm nút <strong className="text-purple-300">Huấn luyện AI cho {symbol}</strong> ở trên — chỉ
          mất 2 giây để AI tự mô phỏng, so sánh và lưu lại bộ quy tắc tối ưu riêng cho mã này!
        </div>
      )}

      {model && (
        <div className="space-y-4">
          {/* Verdict & Learned Rules Banner */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${verdictStyle}`}>
              {model.verdict === 'VERIFIED_EDGE' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {model.verdict_label}
            </span>
            <span className="text-[11px] text-slate-400">
              Đã thử {model.candidates_tested} chiến lược trên {model.bars_used} nến ({model.entry_tf}/{model.trend_tf}) • {model.trained_at_vn}
            </span>
          </div>

          {/* Learned Rule Badges */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 text-xs">
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-2.5">
              <div className="text-[10px] text-purple-200">Chiều tối ưu</div>
              <div className="mt-0.5 font-bold text-white">{dirLabel(model.learned_rules.direction_mode)}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div className="text-[10px] text-slate-400">Ngưỡng điểm</div>
              <div className="mt-0.5 font-mono font-bold text-emerald-300">≥ {model.learned_rules.min_score}đ</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div className="text-[10px] text-slate-400">Chốt lời R:R</div>
              <div className="mt-0.5 font-mono font-bold text-sky-300">1 : {model.learned_rules.tp_rr}</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div className="text-[10px] text-slate-400">Đồng pha 2 khung</div>
              <div className="mt-0.5 font-bold text-slate-100">
                {model.learned_rules.require_mtf_aligned ? 'Bắt buộc' : 'Linh hoạt'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div className="text-[10px] text-slate-400">Né RSI cực đoan</div>
              <div className="mt-0.5 font-bold text-slate-100">
                {model.learned_rules.avoid_rsi_extreme ? 'Có (>72/<28)' : 'Không'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-2.5">
              <div className="text-[10px] text-slate-400">Rủi ro đề xuất</div>
              <div className="mt-0.5 font-mono font-bold text-amber-300">{model.learned_rules.recommended_risk_pct}% / lệnh</div>
            </div>
          </div>

          {/* 3-Column Walk-Forward Proof: Train 70% vs Blind Test 30% vs Baseline 30% */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">
                1. Giai đoạn Học (70% lịch sử cũ)
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">{model.train_span_vn}</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`font-mono text-base font-bold ${model.train_metrics.net_pnl_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {model.train_metrics.net_pnl_pct >= 0 ? '+' : ''}
                  {model.train_metrics.net_pnl_pct}%
                </span>
                <span className="text-slate-300">
                  WR {model.train_metrics.win_rate}% ({model.train_metrics.wins}/{model.train_metrics.trades})
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                PF {model.train_metrics.profit_factor} • Max DD -{model.train_metrics.max_drawdown_pct}%
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
              <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                <Target className="h-3.5 w-3.5" />
                2. Kiểm chứng mù (30% dữ liệu MỚI)
              </div>
              <div className="mt-0.5 text-[10px] text-emerald-200/70">{model.test_span_vn}</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`font-mono text-base font-bold ${model.test_metrics.net_pnl_pct >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {model.test_metrics.net_pnl_pct >= 0 ? '+' : ''}
                  {model.test_metrics.net_pnl_pct}%
                </span>
                <span className="text-white">
                  WR {model.test_metrics.win_rate}% ({model.test_metrics.wins}/{model.test_metrics.trades})
                </span>
              </div>
              <div className="mt-1 text-[11px] text-emerald-200/80">
                PF {model.test_metrics.profit_factor} • Max DD -{model.test_metrics.max_drawdown_pct}%
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="text-[11px] font-semibold text-slate-400">
                3. Mặc định chưa tự học (Cùng 30% mới)
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500">Điểm ≥30 • R:R 1:1.5</div>
              <div className="mt-2 flex items-baseline justify-between">
                <span className={`font-mono text-base font-bold ${model.baseline_test_metrics.net_pnl_pct >= 0 ? 'text-sky-400' : 'text-rose-400'}`}>
                  {model.baseline_test_metrics.net_pnl_pct >= 0 ? '+' : ''}
                  {model.baseline_test_metrics.net_pnl_pct}%
                </span>
                <span className="text-slate-300">
                  WR {model.baseline_test_metrics.win_rate}% ({model.baseline_test_metrics.wins}/{model.baseline_test_metrics.trades})
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-400">
                PF {model.baseline_test_metrics.profit_factor} • Max DD -{model.baseline_test_metrics.max_drawdown_pct}%
              </div>
            </div>
          </div>

          {/* Insights */}
          <div className="space-y-1.5">
            {model.insights.map((line, i) => (
              <div key={i} className="rounded-lg bg-slate-950/70 px-3 py-2 text-xs text-slate-200">
                💡 {line}
              </div>
            ))}
          </div>

          {/* Collapsible Deep Proof (Top 5 Tested Rules + Out-of-Sample Blind Trades) */}
          {!compact && (
            <div>
              <button
                onClick={() => setShowDetails((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-400 hover:text-sky-300"
              >
                {showDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {showDetails
                  ? 'Ẩn bảng so sánh chiến lược & các lệnh kiểm chứng mù'
                  : `Xem chi tiết Top 5 chiến lược AI đã thử & ${model.oos_trades.length} lệnh kiểm chứng mù trên ${model.symbol}`}
              </button>

              {showDetails && (
                <div className="mt-3 space-y-4">
                  {/* Top 5 table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-900 text-slate-400">
                        <tr>
                          <th className="px-3 py-2">#</th>
                          <th className="px-3 py-2">Chiều</th>
                          <th className="px-3 py-2">Điểm</th>
                          <th className="px-3 py-2">R:R</th>
                          <th className="px-3 py-2">Đồng pha</th>
                          <th className="px-3 py-2">Train 70%</th>
                          <th className="px-3 py-2">Test mù 30%</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {model.top_candidates.map((row) => (
                          <tr key={row.rank} className={row.rank === 1 ? 'bg-purple-500/10' : ''}>
                            <td className="px-3 py-2 font-bold text-purple-300">#{row.rank}</td>
                            <td className="px-3 py-2 text-slate-200">{dirLabel(row.direction_mode)}</td>
                            <td className="px-3 py-2 font-mono">≥{row.min_score}</td>
                            <td className="px-3 py-2 font-mono">1:{row.tp_rr}</td>
                            <td className="px-3 py-2">{row.require_mtf_aligned ? 'Có' : 'Không'}</td>
                            <td className="px-3 py-2 font-mono text-slate-300">
                              {row.train_pnl_pct >= 0 ? '+' : ''}
                              {row.train_pnl_pct}% ({row.train_win_rate}% • {row.train_trades}L)
                            </td>
                            <td className={`px-3 py-2 font-mono font-bold ${row.test_pnl_pct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {row.test_pnl_pct >= 0 ? '+' : ''}
                              {row.test_pnl_pct}% ({row.test_win_rate}% • {row.test_trades}L)
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* OOS Blind Trades */}
                  {model.oos_trades.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/80">
                      <div className="border-b border-slate-800 px-3 py-2 text-xs font-semibold text-slate-300">
                        Các lệnh AI mô phỏng trên 30% dữ liệu MỚI NHẤT của {model.symbol}
                      </div>
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-900 text-slate-400">
                          <tr>
                            <th className="px-3 py-2">Thời gian</th>
                            <th className="px-3 py-2">Chiều / Điểm</th>
                            <th className="px-3 py-2">Entry / SL / TP</th>
                            <th className="px-3 py-2">Kết quả</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {model.oos_trades.map((t) => (
                            <tr key={t.id}>
                              <td className="px-3 py-2 text-slate-300">
                                {t.entry_time_vn} → {t.exit_time_vn}
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                    t.direction === 'BUY'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {t.direction} ({t.score >= 0 ? '+' : ''}
                                  {t.score}đ)
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono text-slate-300">
                                {formatPrice(t.entry, model.digits)} /{' '}
                                <span className="text-rose-400">{formatPrice(t.sl, model.digits)}</span> /{' '}
                                <span className="text-emerald-400">{formatPrice(t.tp, model.digits)}</span>
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    t.outcome === 'WIN'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {t.outcome === 'WIN' ? 'ĐÚNG' : 'SAI'} ({t.pnl_r >= 0 ? '+' : ''}
                                  {t.pnl_r}R)
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
