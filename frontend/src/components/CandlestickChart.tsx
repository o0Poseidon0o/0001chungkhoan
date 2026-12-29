import { useEffect, useRef } from 'react';
import {
  createChart,
  ColorType,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type SeriesMarker,
  TickMarkType,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { Info } from 'lucide-react';
import { formatPrice } from '../store/localStore';
import type { AnalysisData, CandlePoint, TickData } from '../types';

const TF_SECONDS: Record<string, number> = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
};

// The library prints UTC by default; show Vietnam time everywhere
const vnFormat = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hourCycle: 'h23',
    ...options,
  });
  return (time: Time) => formatter.format(new Date(Number(time) * 1000));
};
const vnClock = vnFormat({ hour: '2-digit', minute: '2-digit' });
const vnDay = vnFormat({ day: '2-digit', month: '2-digit' });
const vnMonth = vnFormat({ month: '2-digit', year: 'numeric' });
const vnYear = vnFormat({ year: 'numeric' });
const vnFull = vnFormat({ day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

const VN_LOCALIZATION = { timeFormatter: vnFull };
const vnTickMark = (time: Time, type: TickMarkType) => {
  if (type === TickMarkType.Year) return vnYear(time);
  if (type === TickMarkType.Month) return vnMonth(time);
  if (type === TickMarkType.DayOfMonth) return vnDay(time);
  return vnClock(time);
};

interface Props {
  analysis: AnalysisData;
  /** Beginner view: candles and two price zones only */
  simple?: boolean;
  liveTick?: TickData | null;
  showEmas: boolean;
  showLevels: boolean;
  showTrendlines: boolean;
  showMarkers: boolean;
  showSubCharts: boolean;
}

export function CandlestickChart({
  analysis,
  simple = false,
  liveTick,
  showEmas,
  showLevels,
  showTrendlines,
  showMarkers,
  showSubCharts,
}: Props) {
  const mainRef = useRef<HTMLDivElement | null>(null);
  const rsiRef = useRef<HTMLDivElement | null>(null);
  const macdRef = useRef<HTMLDivElement | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const liveCandleRef = useRef<CandlePoint | null>(null);
  const savedViewRef = useRef<{ key: string; range: { from: number; to: number } | null }>({ key: '', range: null });

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    const chart: IChartApi = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: '#0f172a' },
        textColor: '#94a3b8',
      },
      grid: {
        vertLines: { color: '#1e293b' },
        horzLines: { color: '#1e293b' },
      },
      width: el.clientWidth,
      height: simple ? 340 : 430,
      crosshair: { mode: 0 },
      rightPriceScale: { borderColor: '#334155' },
      localization: VN_LOCALIZATION,
      timeScale: {
        tickMarkFormatter: vnTickMark,
        borderColor: '#334155',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#10b981',
      downColor: '#f43f5e',
      borderVisible: false,
      wickUpColor: '#10b981',
      wickDownColor: '#f43f5e',
    });

    const candles = analysis.chart.candles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));
    candleSeries.setData(candles);
    candleSeriesRef.current = candleSeries;
    const lastCandle = analysis.chart.candles[analysis.chart.candles.length - 1];
    liveCandleRef.current = lastCandle ? { ...lastCandle } : null;

    if (showMarkers && analysis.chart.markers?.length) {
      const markers: SeriesMarker<Time>[] = analysis.chart.markers.map((m) => ({
        time: m.time as UTCTimestamp,
        position: m.position,
        color: m.color,
        shape: m.shape,
        text: m.text,
      }));
      candleSeries.setMarkers(markers);
    }

    if (showEmas) {
      const ema20 = chart.addLineSeries({ color: '#f59e0b', lineWidth: 2, title: 'EMA 20' });
      ema20.setData(
        analysis.chart.ema20.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );

      const ema50 = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, title: 'EMA 50' });
      ema50.setData(
        analysis.chart.ema50.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );

      const ema200 = chart.addLineSeries({ color: '#a855f7', lineWidth: 2, title: 'EMA 200' });
      ema200.setData(
        analysis.chart.ema200.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
    }

    if (showTrendlines && analysis.chart.trendlines?.length) {
      analysis.chart.trendlines.forEach((tl) => {
        if (tl.points.length < 2) return;
        const line = chart.addLineSeries({
          color: tl.color,
          lineWidth: 2,
          lineStyle: tl.broken ? LineStyle.Dashed : LineStyle.Solid,
          title: tl.kind === 'uptrend' ? 'Trend Tăng' : 'Trend Giảm',
          lastValueVisible: false,
          priceLineVisible: false,
        });
        const sorted = [...tl.points]
          .sort((a, b) => a.time - b.time)
          .filter((pt, idx, arr) => idx === 0 || pt.time > arr[idx - 1].time);
        if (sorted.length >= 2) {
          line.setData(sorted.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
        }
      });
    }

    if (showLevels) {
      analysis.support_resistance.supports.slice(0, simple ? 1 : 2).forEach((s, idx) => {
        candleSeries.createPriceLine({
          price: s.price,
          color: '#10b981',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: simple ? 'Hay bật lên' : `Hỗ trợ ${idx + 1}`,
        });
      });

      analysis.support_resistance.resistances.slice(0, simple ? 1 : 2).forEach((r, idx) => {
        candleSeries.createPriceLine({
          price: r.price,
          color: '#f43f5e',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: simple ? 'Hay chững lại' : `Kháng cự ${idx + 1}`,
        });
      });

      const plan = analysis.trade_plan;
      if (!simple && plan.active && plan.entry && plan.sl && plan.tp1) {
        candleSeries.createPriceLine({
          price: plan.entry,
          color: '#38bdf8',
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `Vào (${plan.direction})`,
        });
        candleSeries.createPriceLine({
          price: plan.sl,
          color: '#ef4444',
          lineWidth: 2,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'Cắt lỗ (SL)',
        });
        candleSeries.createPriceLine({
          price: plan.tp1,
          color: '#22c55e',
          lineWidth: 2,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: 'Chốt lời TP1',
        });
        if (plan.tp2) {
          candleSeries.createPriceLine({
            price: plan.tp2,
            color: '#4ade80',
            lineWidth: 1,
            lineStyle: LineStyle.SparseDotted,
            axisLabelVisible: true,
            title: 'TP2',
          });
        }
      }
    }

    // Background refreshes rebuild the chart: keep the user's zoom/scroll for the same symbol
    const viewKey = `${analysis.symbol}|${analysis.entry_tf}|${simple}`;
    const savedView = savedViewRef.current;
    if (savedView.key === viewKey && savedView.range) {
      // Stored relative to the newest candle, so the view follows new candles
      chart.timeScale().setVisibleLogicalRange({
        from: savedView.range.from + candles.length,
        to: savedView.range.to + candles.length,
      });
    } else if (simple) {
      // Recent candles only, large enough to read
      chart.timeScale().setVisibleLogicalRange({ from: candles.length - (analysis.entry_tf === 'M5' ? 60 : 90), to: candles.length + 3 });
    } else {
      chart.timeScale().fitContent();
    }

    const handleResize = () => {
      if (mainRef.current) chart.applyOptions({ width: mainRef.current.clientWidth });
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      const range = chart.timeScale().getVisibleLogicalRange();
      savedViewRef.current = {
        key: viewKey,
        range: range && {
          from: range.from - candles.length,
          to: range.to - candles.length,
        },
      };
      candleSeriesRef.current = null;
      chart.remove();
    };
  }, [analysis, simple, showEmas, showLevels, showTrendlines, showMarkers]);

  // Move the newest candle with every live tick, starting a new one when its time is up
  useEffect(() => {
    const series = candleSeriesRef.current;
    const candle = liveCandleRef.current;
    if (!series || !candle || !liveTick?.time) return;
    if (liveTick.market_state && liveTick.market_state !== 'REGULAR') return;
    const barSeconds = TF_SECONDS[analysis.entry_tf] ?? 900;
    if (liveTick.time < candle.time) return;
    const barsAhead = Math.floor((liveTick.time - candle.time) / barSeconds);
    if (barsAhead > 0) {
      // Some feeds only send finished candles; the next refresh replaces this with real data
      candle.time += barsAhead * barSeconds;
      candle.open = candle.close;
      candle.high = candle.open;
      candle.low = candle.open;
    }
    candle.close = liveTick.bid;
    candle.high = Math.max(candle.high, liveTick.bid);
    candle.low = Math.min(candle.low, liveTick.bid);
    series.update({ ...candle, time: candle.time as UTCTimestamp });
  }, [liveTick, analysis, simple, showEmas, showLevels, showTrendlines, showMarkers]);

  // Sub-charts: RSI (14) and MACD Histogram
  useEffect(() => {
    if (!showSubCharts) return;
    const cleanups: Array<() => void> = [];

    if (rsiRef.current && analysis.chart.rsi?.length) {
      const el = rsiRef.current;
      const rsiChart = createChart(el, {
        layout: { background: { type: ColorType.Solid, color: '#0f172a' }, textColor: '#94a3b8' },
        grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
        width: el.clientWidth,
        height: 120,
        rightPriceScale: { borderColor: '#334155' },
        localization: VN_LOCALIZATION,
        timeScale: { tickMarkFormatter: vnTickMark, borderColor: '#334155', timeVisible: true, secondsVisible: false },
      });
      const rsiSeries = rsiChart.addLineSeries({ color: '#38bdf8', lineWidth: 2, title: 'RSI 14' });
      rsiSeries.setData(
        analysis.chart.rsi.map((p) => ({ time: p.time as UTCTimestamp, value: p.value }))
      );
      rsiSeries.createPriceLine({
        price: 70,
        color: '#f43f5e',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Quá mua 70',
      });
      rsiSeries.createPriceLine({
        price: 30,
        color: '#10b981',
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: 'Quá bán 30',
      });
      rsiChart.timeScale().fitContent();
      const onResize = () => {
        if (rsiRef.current) rsiChart.applyOptions({ width: rsiRef.current.clientWidth });
      };
      window.addEventListener('resize', onResize);
      cleanups.push(() => {
        window.removeEventListener('resize', onResize);
        rsiChart.remove();
      });
    }

    if (macdRef.current && analysis.chart.macd_hist?.length) {
      const el = macdRef.current;
      const macdChart = createChart(el, {
        layout: { background: { type: ColorType.Solid, color: '#0f172a' }, textColor: '#94a3b8' },
        grid: { vertLines: { color: '#1e293b' }, horzLines: { color: '#1e293b' } },
        width: el.clientWidth,
        height: 110,
        rightPriceScale: { borderColor: '#334155' },
        localization: VN_LOCALIZATION,
        timeScale: { tickMarkFormatter: vnTickMark, borderColor: '#334155', timeVisible: true, secondsVisible: false },
      });
      const hist = macdChart.addHistogramSeries({ title: 'MACD Hist' });
      hist.setData(
        analysis.chart.macd_hist.map((p) => ({
          time: p.time as UTCTimestamp,
          value: p.value,
          color: p.color || (p.value >= 0 ? '#10b981' : '#f43f5e'),
        }))
      );
      macdChart.timeScale().fitContent();
      const onResize = () => {
        if (macdRef.current) macdChart.applyOptions({ width: macdRef.current.clientWidth });
      };
      window.addEventListener('resize', onResize);
      cleanups.push(() => {
        window.removeEventListener('resize', onResize);
        macdChart.remove();
      });
    }

    return () => cleanups.forEach((fn) => fn());
  }, [analysis, showSubCharts]);

  const digits = analysis.tick.digits ?? 2;
  const price = analysis.tick.bid;
  const { ema20, ema50, ema200, rsi, macd_hist, dist_ema20_atr } = analysis.indicators;
  const sup1 = analysis.support_resistance.supports[0];
  const res1 = analysis.support_resistance.resistances[0];

  if (simple) {
    return (
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
        <p className="px-4 py-3 text-sm text-slate-300">
          Mỗi cột là giá trong {analysis.entry_tf === 'M5' ? '5 phút' : '4 giờ'}.{' '}
          <span className="text-emerald-300">Xanh là tăng</span>,{' '}
          <span className="text-rose-300">đỏ là giảm</span>.
        </p>
        <div ref={mainRef} className="w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-semibold text-slate-100">
              {analysis.symbol} ({analysis.entry_tf} / Xu hướng {analysis.trend_tf})
            </span>
            <span>{analysis.chart_meta.span_text}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> EMA20 (Ngắn)
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-400" /> EMA50 (Trung)
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-purple-400" /> EMA200 (Dài)
            </span>
          </div>
        </div>
        <div ref={mainRef} className="w-full" />

        {showSubCharts && (
          <div className="divide-y divide-slate-800 border-t border-slate-800">
            <div>
              <div className="flex items-center justify-between bg-slate-950/60 px-3 py-1 text-[11px] text-slate-400">
                <span>
                  <strong className="text-sky-300">RSI (14) = {rsi.toFixed(1)}</strong> — Trên 70: Quá
                  mua (nóng) • Dưới 30: Quá bán (lạnh)
                </span>
                <span>
                  {rsi > 70
                    ? '🔥 Đang nóng, tránh mua đuổi'
                    : rsi < 30
                      ? '❄️ Quá bán sâu, dễ hồi'
                      : rsi >= 52
                        ? '💪 Lực mua khỏe'
                        : rsi <= 48
                          ? '📉 Lực bán chiếm ưu thế'
                          : '⚖️ Trung tính'}
                </span>
              </div>
              <div ref={rsiRef} className="w-full" />
            </div>

            <div>
              <div className="flex items-center justify-between bg-slate-950/60 px-3 py-1 text-[11px] text-slate-400">
                <span>
                  <strong className="text-emerald-300">MACD Histogram ({macd_hist})</strong> — Cột
                  xanh: đà tăng • Cột đỏ: đà giảm
                </span>
                <span>{macd_hist >= 0 ? 'Động lượng dương (Phe mua)' : 'Động lượng âm (Phe bán)'}</span>
              </div>
              <div ref={macdRef} className="w-full" />
            </div>
          </div>
        )}
      </div>

      {/* Live Chart Line Decoder ("Các đường trên biểu đồ đang nói lên điều gì?") */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
        <div className="flex items-center gap-2 text-sm font-bold text-white">
          <Info className="h-4 w-4 text-sky-400" />
          Các đường trên biểu đồ đang nói lên điều gì?
        </div>

        {analysis.chart.ema_explain && (
          <p className="mt-2 rounded-xl border border-sky-500/20 bg-sky-500/10 p-3 text-xs leading-relaxed text-sky-100">
            {analysis.chart.ema_explain}
          </p>
        )}

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-amber-400">🟡 Đường Vàng — EMA 20</span>
              <span className="font-mono text-slate-200">{formatPrice(ema20, digits)}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Nhịp tăng/giảm ngắn hạn. Giá đang{' '}
              <strong className={price >= ema20 ? 'text-emerald-300' : 'text-rose-300'}>
                {price >= ema20 ? 'NẰM TRÊN' : 'NẰM DƯỚI'}
              </strong>{' '}
              EMA20 ({dist_ema20_atr >= 0 ? '+' : ''}
              {dist_ema20_atr}×ATR).
              {Math.abs(dist_ema20_atr) > 2
                ? ' Giá đang đi khá xa đường Vàng, dễ có nhịp hút hồi.'
                : ' Giá đang bám sát đường Vàng.'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sky-400">🔵 Đường Xanh — EMA 50</span>
              <span className="font-mono text-slate-200">{formatPrice(ema50, digits)}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Xu hướng trung hạn. EMA20 đang{' '}
              <strong className={ema20 >= ema50 ? 'text-emerald-300' : 'text-rose-300'}>
                {ema20 >= ema50 ? 'nằm trên EMA50 (nghiêng tăng)' : 'nằm dưới EMA50 (nghiêng giảm)'}
              </strong>
              .
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-purple-400">🟣 Đường Tím — EMA 200</span>
              <span className="font-mono text-slate-200">{formatPrice(ema200, digits)}</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Ranh giới xu hướng lớn. Giá{' '}
              <strong className={price >= ema200 ? 'text-emerald-300' : 'text-rose-300'}>
                {price >= ema200 ? 'trên EMA200 (Thị trường Tăng)' : 'dưới EMA200 (Thị trường Giảm)'}
              </strong>
              .
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-400">┄ Nét đứt Xanh — Hỗ trợ</span>
              <span className="font-mono text-slate-200">
                {sup1 ? formatPrice(sup1.price, digits) : 'Chưa rõ'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Vùng "sàn đỡ giá" nơi phe mua từng nhảy vào đỡ
              {sup1?.touches ? ` (${sup1.touches} lần chạm)` : ''}. Nguyên tắc: canh Mua gần sàn, đặt
              SL dưới sàn.
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-rose-400">┄ Nét đứt Đỏ — Kháng cự</span>
              <span className="font-mono text-slate-200">
                {res1 ? formatPrice(res1.price, digits) : 'Chưa rõ'}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              Vùng "trần cản giá" nơi dễ gặp lực bán chốt lời
              {res1?.touches ? ` (${res1.touches} lần chạm)` : ''}. Tránh bấm Mua ngay sát trần!
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-teal-300">📐 Trendline & Mũi tên</span>
              <span className="text-[11px] text-slate-400">
                {analysis.chart.trendlines?.length || 0} đường
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {analysis.chart.trendlines?.length
                ? analysis.chart.trendlines.map((t) => t.label).join(' • ')
                : 'Đường chéo nối Đỉnh/Đáy tự động; mũi tên MUA/BÁN đánh dấu điểm cắt EMA20/50.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
