import { useState } from 'react';
import { Loader2, Search, ShoppingCart } from 'lucide-react';
import { CandlestickChart } from './CandlestickChart';
import { formatPrice } from '../store/localStore';
import type { AnalysisData, MarketCategory, MarketState, SymbolItem, TickData } from '../types';

export type ChartSpan = 'today' | 'weeks';

export interface PracticeOrder {
  entry: number;
  sl: number;
  tp1: number;
  lossUsd: number;
  gainUsd: number;
}

interface Props {
  symbol: string;
  categories: MarketCategory[];
  symbols: SymbolItem[];
  activeCategory: string;
  onCategoryChange: (id: string) => void;
  onSymbolChange: (sym: string) => void;
  analysis: AnalysisData | null | undefined;
  tick: TickData | null | undefined;
  chartTick: TickData | null;
  chartSpan: ChartSpan;
  onChartSpanChange: (span: ChartSpan) => void;
  /** 5-minute candles; null while loading */
  todayAnalysis: AnalysisData | null;
  todayFailed: boolean;
  direction: 'up' | 'down' | 'flat';
  /** Vietnam time of the next opening, or '' when unknown */
  nextOpen: string;
  loading: boolean;
  error: string;
  liveFailed: boolean;
  onRetry: () => void;
  /** True when every rule agrees that buying is reasonable */
  buyApproved: boolean;
  order: PracticeOrder | null;
  equity: number;
  onPracticeBuy: () => void;
  bought: boolean;
  onGoToPaper: () => void;
  updatedAt: string;
}

const SIMPLE_CATEGORIES = ['vn_stocks', 'stocks', 'commodities', 'crypto'];

const STATE_TEXT: Record<MarketState, string> = {
  REGULAR: '🟢 Đang giao dịch, giá tự cập nhật',
  PRE: '🟡 Chưa mở cửa',
  POST: '🟡 Đã hết giờ chính',
  BREAK: '🟡 Đang nghỉ trưa',
  CLOSED: '🔴 Đang đóng cửa',
};

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();

/** Accept what a beginner types: "fpt", "vietcombank", "apple", "AMD"... */
function resolveSearch(input: string, symbols: SymbolItem[], category: string): string {
  const q = normalize(input);
  const match =
    symbols.find((s) => normalize(s.name) === q || normalize(s.name) === `${q}.vn`) ??
    symbols.find((s) => q.length >= 3 && normalize(s.short).includes(q));
  if (match) return match.name;
  const raw = input.trim().toUpperCase();
  return category === 'vn_stocks' && /^[A-Z0-9]{3}$/.test(raw) ? `${raw}.VN` : raw;
}

function conclude(a: AnalysisData, buyApproved: boolean) {
  // Must agree with the "too hot" tile below
  const tooHot = a.indicators.rsi > 70;
  if (buyApproved && !tooHot) {
    return {
      icon: '👍',
      title: 'Tín hiệu đang tốt',
      text: 'Phần lớn dấu hiệu ủng hộ giá đi lên. Đây là lúc phù hợp để mua thử bằng tiền ảo.',
      cls: 'border-emerald-500/40 bg-emerald-500/10',
      titleCls: 'text-emerald-300',
    };
  }
  if (a.verdict === 'SELL' || a.verdict === 'STRONG_SELL') {
    return {
      icon: '👎',
      title: 'Tín hiệu đang xấu',
      text: 'Giá đang nghiêng về phía giảm. Người mới chưa nên mua lúc này.',
      cls: 'border-rose-500/40 bg-rose-500/10',
      titleCls: 'text-rose-300',
    };
  }
  return {
    icon: '✋',
    title: 'Nên chờ thêm',
    text: tooHot
      ? 'Giá vừa tăng rất nhanh, mua lúc này dễ trúng đỉnh. Hãy đợi giá dịu lại.'
      : 'Các dấu hiệu chưa đủ rõ hoặc đang trái ngược nhau. Chưa mua cũng là một quyết định tốt.',
    cls: 'border-amber-500/40 bg-amber-500/10',
    titleCls: 'text-amber-300',
  };
}

function explain(a: AnalysisData, price: string, money: (v?: number) => string) {
  const trend =
    a.htf.bias === 'BULLISH'
      ? { value: 'Đang đi lên', text: 'Thời gian qua, giá có xu hướng ngày càng cao hơn.', good: 1 }
      : a.htf.bias === 'BEARISH'
        ? { value: 'Đang đi xuống', text: 'Thời gian qua, giá có xu hướng ngày càng thấp hơn.', good: -1 }
        : { value: 'Đi ngang', text: 'Giá lên xuống quanh một mức, chưa chọn hướng.', good: 0 };

  const rsi = a.indicators.rsi;
  const heat =
    rsi > 70
      ? { value: 'Quá nóng', text: 'Giá vừa tăng rất nhanh. Mua lúc này dễ mua trúng đỉnh.', good: -1 }
      : rsi < 30
        ? { value: 'Quá lạnh', text: 'Giá vừa giảm rất mạnh. Có thể bật lại, nhưng cũng có thể giảm tiếp.', good: 0 }
        : { value: 'Bình thường', text: 'Giá không tăng quá nóng, cũng không giảm quá sâu.', good: 1 };

  const low = a.support_resistance.supports[0]?.price;
  const high = a.support_resistance.resistances[0]?.price;
  return [
    { q: 'Giá đang đi hướng nào?', term: 'xu hướng', ...trend },
    { q: 'Có đang tăng quá nóng không?', term: `RSI = ${rsi.toFixed(0)}`, ...heat },
    {
      q: 'Các mốc giá cần nhớ',
      term: 'hỗ trợ và kháng cự',
      value: `Hiện tại ${price}`,
      text:
        [
          low && `Khi giảm, giá hay bật lên quanh ${money(low)}.`,
          high && `Khi tăng, giá hay chững lại quanh ${money(high)}.`,
        ]
          .filter(Boolean)
          .join(' ') || 'Chưa có mốc nào rõ ràng gần giá hiện tại.',
      good: 0,
    },
  ];
}

export function SimpleMarketView(p: Props) {
  const [search, setSearch] = useState('');
  const { analysis: a, tick } = p;
  const info = p.symbols.find((s) => s.name === (a?.symbol ?? p.symbol));
  const digits = a?.tick.digits ?? 2;
  const isVn = (a?.symbol ?? p.symbol).toUpperCase().endsWith('.VN');
  const isUsd = Boolean(info && ['stocks', 'commodities', 'crypto'].includes(info.category));
  const money = (v?: number | null) =>
    `${isUsd ? '$' : ''}${formatPrice(v, digits)}${isVn ? ' đ' : ''}`;
  const usd = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;

  const result = a ? conclude(a, p.buyApproved) : null;
  const change = tick?.change_pct;
  const paused = Boolean(tick?.market_state && tick.market_state !== 'REGULAR');
  const chartAnalysis = p.chartSpan === 'today' && !p.todayFailed ? p.todayAnalysis : a;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Step 1 */}
      <section className="space-y-3">
        <h2 className="text-lg font-bold text-white">1. Chọn mã muốn xem</h2>
        <div className="flex flex-wrap gap-2">
          {p.categories
            .filter((c) => SIMPLE_CATEGORIES.includes(c.id))
            .map((c) => (
              <button
                key={c.id}
                onClick={() => p.onCategoryChange(c.id)}
                className={`rounded-xl px-4 py-2 text-sm font-medium ${
                  p.activeCategory === c.id
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {c.icon} {c.label}
              </button>
            ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {p.symbols
            .filter((s) => s.category === p.activeCategory)
            .map((s) => (
              <button
                key={s.name}
                onClick={() => p.onSymbolChange(s.name)}
                title={s.description}
                className={`rounded-xl border px-3 py-2 text-sm ${
                  p.symbol.toUpperCase() === s.name
                    ? 'border-sky-400 bg-sky-500/20 font-semibold text-sky-100'
                    : 'border-slate-800 bg-slate-900 text-slate-200 hover:border-slate-600'
                }`}
              >
                {s.short}
              </button>
            ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!search.trim()) return;
            p.onSymbolChange(resolveSearch(search, p.symbols, p.activeCategory));
            setSearch('');
          }}
          className="flex max-w-md gap-2"
        >
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Tìm mã khác"
            placeholder="Tìm mã khác, ví dụ: Vietcombank, Apple"
            className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-4 py-2 text-sm text-slate-100 hover:bg-slate-700"
          >
            <Search className="h-4 w-4" /> Tìm
          </button>
        </form>
      </section>

      {p.error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-100">
          <p className="font-semibold">Chưa tải được mã {p.symbol}</p>
          <p className="mt-1">Có thể mã gõ chưa đúng hoặc mạng đang chậm. Hãy chọn mã khác hoặc thử lại.</p>
          <button
            onClick={p.onRetry}
            className="mt-3 rounded-lg bg-slate-800 px-4 py-2 font-medium text-white hover:bg-slate-700"
          >
            Thử lại
          </button>
        </div>
      )}

      {p.loading && (
        <div className="flex items-center gap-2 text-sm text-slate-300">
          <Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> Đang tải {p.symbol}...
        </div>
      )}

      {a && result && !p.error && (
        <div className={`space-y-6 ${p.loading ? 'pointer-events-none opacity-50' : ''}`}>
          {/* Step 2 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">2. Xem kết luận</h2>
            <div className={`rounded-2xl border p-5 ${result.cls}`}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-sm text-slate-300">
                    {info ? `${info.short} (${a.symbol})` : a.symbol}
                  </div>
                  <div className="mt-1 text-3xl font-bold text-white">
                    {/* A new key replays the flash each time the price changes */}
                    <span key={tick?.bid} className={p.direction === 'flat' ? '' : `price-${p.direction}`}>
                      {money(tick?.bid)}
                    </span>
                  </div>
                  {change != null && (
                    <div className={`mt-1 text-sm ${change >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {change >= 0 ? 'Tăng' : 'Giảm'} {Math.abs(change).toFixed(2)}% trong phiên
                    </div>
                  )}
                  {tick?.ext_price != null && (
                    <div className="mt-1 text-sm text-amber-200">
                      Giá giao dịch ngoài giờ: {money(tick.ext_price)}
                    </div>
                  )}
                </div>
                <div className="max-w-md">
                  <div className={`text-2xl font-bold ${result.titleCls}`}>
                    {result.icon} {result.title}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-100">{result.text}</p>
                </div>
              </div>
              <p className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-300">
                {tick?.market_state ? `${STATE_TEXT[tick.market_state]}. ` : ''}
                Giá lúc {p.updatedAt}
                {tick?.delay_min ? `, chậm khoảng ${tick.delay_min} phút so với thực tế` : ''}.
                {p.liveFailed ? ' Đang mất kết nối, app sẽ tự thử lại.' : ''}
              </p>
            </div>

            <h3 className="pt-1 text-base font-semibold text-white">Vì sao?</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {explain(a, money(tick?.bid), money).map((item) => (
                <div key={item.q} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                  <div className="text-sm text-slate-300">{item.q}</div>
                  <div
                    className={`mt-1 text-lg font-bold ${
                      item.good > 0 ? 'text-emerald-300' : item.good < 0 ? 'text-rose-300' : 'text-white'
                    }`}
                  >
                    {item.value}
                  </div>
                  <p className="mt-1 text-sm leading-relaxed text-slate-300">{item.text}</p>
                  <p className="mt-2 text-xs text-slate-400">Thuật ngữ: {item.term}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <h3 className="text-base font-semibold text-white">Biểu đồ giá</h3>
              <div role="group" aria-label="Khoảng thời gian" className="flex rounded-xl border border-slate-700 p-0.5 text-sm">
                {(['today', 'weeks'] as const).map((span) => (
                  <button
                    key={span}
                    aria-pressed={p.chartSpan === span}
                    onClick={() => p.onChartSpanChange(span)}
                    className={`rounded-lg px-3 py-1.5 font-medium ${
                      p.chartSpan === span ? 'bg-slate-700 text-white' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {span === 'today' ? 'Vài giờ qua' : 'Vài tuần qua'}
                  </button>
                ))}
              </div>
            </div>

            {paused && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
                <p>
                  Biểu đồ đang đứng yên vì thị trường này chưa giao dịch.
                  {p.nextOpen && ` Mở cửa lúc ${p.nextOpen} (giờ VN), trừ ngày lễ.`}
                </p>
                <button
                  onClick={() => p.onSymbolChange('BTCUSD')}
                  className="rounded-lg bg-slate-800 px-3 py-2 font-medium text-white hover:bg-slate-700"
                >
                  Xem Bitcoin, chạy 24/7
                </button>
              </div>
            )}

            {chartAnalysis ? (
              <CandlestickChart
                simple
                analysis={chartAnalysis}
                liveTick={p.chartTick}
                showEmas={false}
                showLevels={chartAnalysis === a}
                showTrendlines={false}
                showMarkers={false}
                showSubCharts={false}
              />
            ) : (
              <div className="flex h-[392px] items-center justify-center gap-2 rounded-2xl border border-slate-800 bg-slate-900 text-sm text-slate-300">
                <Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> Đang tải biểu đồ...
              </div>
            )}
          </section>

          {/* Step 3 */}
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-white">3. Tập mua bằng tiền ảo</h2>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-sm leading-relaxed text-slate-200">
                Bạn đang có <strong className="text-white">{usd(p.equity)} tiền ảo</strong>. Mua thử không
                mất tiền thật, và app sẽ tự đóng lệnh giúp bạn:
              </p>
              {p.order && (
                <ul className="mt-3 space-y-2 text-sm text-slate-200">
                  <li>
                    🔻 Nếu giá xuống <strong>{money(p.order.sl)}</strong>: tự bán, lỗ khoảng{' '}
                    <strong className="text-rose-300">{usd(p.order.lossUsd)}</strong>
                  </li>
                  <li>
                    🎯 Nếu giá lên <strong>{money(p.order.tp1)}</strong>: tự bán, lời khoảng{' '}
                    <strong className="text-emerald-300">{usd(p.order.gainUsd)}</strong>
                  </li>
                </ul>
              )}
              {p.bought ? (
                <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-emerald-500/15 p-3 text-sm text-emerald-100">
                  ✅ Đã mua thử {info?.short ?? a.symbol}.
                  <button
                    onClick={p.onGoToPaper}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Xem lệnh của tôi
                  </button>
                </div>
              ) : (
                <button
                  onClick={p.onPracticeBuy}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-base font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <ShoppingCart className="h-5 w-5" /> Mua thử {info?.short ?? a.symbol}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
