import { useEffect, useRef } from 'react';
import { createChart, ColorType, LineStyle, type UTCTimestamp } from 'lightweight-charts';
import type { AnalysisData } from '../types';

interface Props {
  analysis: AnalysisData;
  showEmas: boolean;
  showLevels: boolean;
}

export function CandlestickChart({ analysis, showEmas, showLevels }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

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
      height: 430,
      crosshair: {
        mode: 0,
      },
      rightPriceScale: {
        borderColor: '#334155',
      },
      timeScale: {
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

    if (showEmas) {
      const ema20 = chart.addLineSeries({ color: '#f59e0b', lineWidth: 2, title: 'EMA 20' });
      ema20.setData(analysis.chart.ema20.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));

      const ema50 = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, title: 'EMA 50' });
      ema50.setData(analysis.chart.ema50.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));

      const ema200 = chart.addLineSeries({ color: '#a855f7', lineWidth: 2, title: 'EMA 200' });
      ema200.setData(analysis.chart.ema200.map((p) => ({ time: p.time as UTCTimestamp, value: p.value })));
    }

    if (showLevels) {
      analysis.support_resistance.supports.slice(0, 2).forEach((s, idx) => {
        candleSeries.createPriceLine({
          price: s.price,
          color: '#10b981',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `Hỗ trợ ${idx + 1}`,
        });
      });

      analysis.support_resistance.resistances.slice(0, 2).forEach((r, idx) => {
        candleSeries.createPriceLine({
          price: r.price,
          color: '#f43f5e',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `Kháng cự ${idx + 1}`,
        });
      });

      const plan = analysis.trade_plan;
      if (plan.active && plan.entry && plan.sl && plan.tp1) {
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
      }
    }

    chart.timeScale().fitContent();

    const handleResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [analysis, showEmas, showLevels]);

  return (
    <div className="relative w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2 text-xs text-slate-400">
        <div className="flex items-center gap-3">
          <span className="font-semibold text-slate-200">
            {analysis.symbol} ({analysis.entry_tf} / Xu hướng {analysis.trend_tf})
          </span>
          <span>{analysis.chart_meta.span_text}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" /> EMA20
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-sky-400" /> EMA50
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-purple-400" /> EMA200
          </span>
        </div>
      </div>
      <div ref={containerRef} className="w-full" />
    </div>
  );
}
