import type {
  LocalAISettings,
  LocalPaperPortfolio,
  LocalPaperTrade,
  SelfLearningStats,
  TickData,
} from '../types';

const PAPER_KEY = 'stocksense_paper_portfolio_v1';
const LESSON_KEY = 'stocksense_completed_lessons_v1';
const AI_KEY = 'stocksense_ai_settings_v1';

export const DEFAULT_PORTFOLIO: LocalPaperPortfolio = {
  initialBalance: 10000,
  cashBalance: 10000,
  trades: [],
};

export function loadPortfolio(): LocalPaperPortfolio {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (!raw) return { ...DEFAULT_PORTFOLIO, trades: [] };
    const parsed = JSON.parse(raw) as LocalPaperPortfolio;
    if (typeof parsed.initialBalance !== 'number' || !Array.isArray(parsed.trades)) {
      return { ...DEFAULT_PORTFOLIO, trades: [] };
    }
    return parsed;
  } catch {
    return { ...DEFAULT_PORTFOLIO, trades: [] };
  }
}

export function savePortfolio(p: LocalPaperPortfolio): void {
  try {
    localStorage.setItem(PAPER_KEY, JSON.stringify(p));
  } catch {
    // ignore storage quota errors
  }
}

export function resetPortfolio(initialBalance = 10000): LocalPaperPortfolio {
  const next: LocalPaperPortfolio = {
    initialBalance,
    cashBalance: initialBalance,
    trades: [],
  };
  savePortfolio(next);
  return next;
}

export interface OpenTradeInput {
  symbol: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  sl: number;
  tp1: number;
  riskPct: number;
  digits: number;
  note: string;
  score?: number;
  source?: 'USER' | 'AI_AUTO';
  mtfAligned?: boolean;
  counterTrend?: boolean;
  rsiAtEntry?: number;
  htfBias?: string;
}

export function openPaperTrade(
  portfolio: LocalPaperPortfolio,
  params: OpenTradeInput
): LocalPaperPortfolio {
  const equity = computePortfolioStats(portfolio).equity;
  const riskUsd = Math.max(10, (equity * params.riskPct) / 100);
  const stopDist = Math.abs(params.entryPrice - params.sl);
  const safeDist = stopDist > 0 ? stopDist : Math.max(params.entryPrice * 0.01, 0.01);
  const qty = Number((riskUsd / safeDist).toFixed(4));

  const trade: LocalPaperTrade = {
    id: `PT-${Date.now().toString(36).toUpperCase().slice(-5)}${Math.floor(Math.random() * 90 + 10)}`,
    symbol: params.symbol,
    direction: params.direction,
    entryPrice: params.entryPrice,
    currentPrice: params.entryPrice,
    sl: params.sl,
    tp1: params.tp1,
    riskUsd: Number(riskUsd.toFixed(2)),
    qty,
    digits: params.digits,
    status: 'OPEN',
    pnlUsd: 0,
    pnlPct: 0,
    openedAt: new Date().toLocaleString('vi-VN', { hour12: false }),
    note: params.note,
    score: params.score,
    source: params.source ?? 'USER',
    mtfAligned: params.mtfAligned,
    counterTrend: params.counterTrend,
    rsiAtEntry: params.rsiAtEntry,
    htfBias: params.htfBias,
  };

  const next: LocalPaperPortfolio = {
    ...portfolio,
    trades: [trade, ...portfolio.trades],
  };
  savePortfolio(next);
  return next;
}

export function syncPortfolioWithQuotes(
  portfolio: LocalPaperPortfolio,
  quotes: Record<string, TickData>
): LocalPaperPortfolio {
  let cashDelta = 0;
  let changed = false;

  const updatedTrades = portfolio.trades.map((tr) => {
    if (tr.status !== 'OPEN') return tr;
    const q = quotes[tr.symbol.toUpperCase()];
    if (!q) return tr;

    const mark = tr.direction === 'BUY' ? q.bid : q.ask;
    const diff = tr.direction === 'BUY' ? mark - tr.entryPrice : tr.entryPrice - mark;
    const pnlUsd = Number((diff * tr.qty).toFixed(2));
    const pnlPct = tr.entryPrice > 0 ? Number(((diff / tr.entryPrice) * 100).toFixed(2)) : 0;

    let status: LocalPaperTrade['status'] = 'OPEN';
    let closedAt = tr.closedAt;

    if (tr.direction === 'BUY') {
      if (mark <= tr.sl) status = 'LOSS';
      else if (mark >= tr.tp1) status = 'WIN';
    } else {
      if (mark >= tr.sl) status = 'LOSS';
      else if (mark <= tr.tp1) status = 'WIN';
    }

    if (status !== 'OPEN') {
      closedAt = new Date().toLocaleString('vi-VN', { hour12: false });
      cashDelta += pnlUsd;
    }

    changed = true;
    return {
      ...tr,
      currentPrice: mark,
      pnlUsd,
      pnlPct,
      status,
      closedAt,
    };
  });

  if (!changed) return portfolio;
  const next: LocalPaperPortfolio = {
    ...portfolio,
    cashBalance: Number((portfolio.cashBalance + cashDelta).toFixed(2)),
    trades: updatedTrades,
  };
  savePortfolio(next);
  return next;
}

export function closePaperTradeManual(
  portfolio: LocalPaperPortfolio,
  tradeId: string,
  exitPrice?: number
): LocalPaperPortfolio {
  let cashDelta = 0;
  const updatedTrades = portfolio.trades.map((tr) => {
    if (tr.id !== tradeId || tr.status !== 'OPEN') return tr;
    const closePrice = exitPrice ?? tr.currentPrice;
    const diff = tr.direction === 'BUY' ? closePrice - tr.entryPrice : tr.entryPrice - closePrice;
    const pnlUsd = Number((diff * tr.qty).toFixed(2));
    const pnlPct = tr.entryPrice > 0 ? Number(((diff / tr.entryPrice) * 100).toFixed(2)) : 0;
    cashDelta += pnlUsd;
    return {
      ...tr,
      currentPrice: closePrice,
      pnlUsd,
      pnlPct,
      status: (pnlUsd >= 0 ? 'WIN' : 'LOSS') as LocalPaperTrade['status'],
      closedAt: new Date().toLocaleString('vi-VN', { hour12: false }),
    };
  });

  const next: LocalPaperPortfolio = {
    ...portfolio,
    cashBalance: Number((portfolio.cashBalance + cashDelta).toFixed(2)),
    trades: updatedTrades,
  };
  savePortfolio(next);
  return next;
}

export function computePortfolioStats(portfolio: LocalPaperPortfolio) {
  const openTrades = portfolio.trades.filter((t) => t.status === 'OPEN');
  const closedTrades = portfolio.trades.filter((t) => t.status !== 'OPEN');
  const floatingPnl = openTrades.reduce((acc, t) => acc + t.pnlUsd, 0);
  const realizedPnl = closedTrades.reduce((acc, t) => acc + t.pnlUsd, 0);
  const equity = Number((portfolio.cashBalance + floatingPnl).toFixed(2));
  const totalReturnPct =
    portfolio.initialBalance > 0
      ? Number((((equity - portfolio.initialBalance) / portfolio.initialBalance) * 100).toFixed(2))
      : 0;
  const wins = closedTrades.filter((t) => t.pnlUsd > 0).length;
  const winRate = closedTrades.length > 0 ? Number(((wins / closedTrades.length) * 100).toFixed(1)) : 0;

  return {
    equity,
    cashBalance: portfolio.cashBalance,
    floatingPnl: Number(floatingPnl.toFixed(2)),
    realizedPnl: Number(realizedPnl.toFixed(2)),
    totalReturnPct,
    openCount: openTrades.length,
    closedCount: closedTrades.length,
    wins,
    winRate,
  };
}

function calcWr(trades: LocalPaperTrade[]): number | null {
  if (!trades.length) return null;
  const wins = trades.filter((t) => t.pnlUsd > 0).length;
  return Number(((wins / trades.length) * 100).toFixed(1));
}

/**
 * AI Self-Learning Engine:
 * Analyzes closed virtual trades to discover which setups actually won vs lost,
 * adapts signal thresholds & MTF filters automatically, and produces a live learning context
 * fed directly into Gemini / Claude / OpenAI / Built-in AI decisions.
 */
export function computeSelfLearningStats(portfolio: LocalPaperPortfolio): SelfLearningStats {
  const closed = portfolio.trades.filter((t) => t.status !== 'OPEN');
  const wins = closed.filter((t) => t.pnlUsd > 0);
  const losses = closed.filter((t) => t.pnlUsd <= 0);
  const grossWin = wins.reduce((s, t) => s + t.pnlUsd, 0);
  const grossLoss = Math.abs(losses.reduce((s, t) => s + t.pnlUsd, 0));
  const winRate = closed.length ? Number(((wins.length / closed.length) * 100).toFixed(1)) : 0;
  const profitFactor =
    grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(2)) : grossWin > 0 ? 9.99 : 0;

  const buys = closed.filter((t) => t.direction === 'BUY');
  const sells = closed.filter((t) => t.direction === 'SELL');
  const aligned = closed.filter((t) => t.mtfAligned === true);
  const counter = closed.filter((t) => t.counterTrend === true || t.mtfAligned === false);
  const highScore = closed.filter((t) => Math.abs(t.score ?? 0) >= 50);
  const midScore = closed.filter((t) => {
    const sc = Math.abs(t.score ?? 0);
    return sc >= 30 && sc < 50;
  });

  const buyWinRate = calcWr(buys);
  const sellWinRate = calcWr(sells);
  const alignedWinRate = calcWr(aligned);
  const counterWinRate = calcWr(counter);
  const highScoreWinRate = calcWr(highScore);
  const midScoreWinRate = calcWr(midScore);

  let recommendedMinScore = 35;
  let recommendRequireMtfAligned = false;
  let recommendedRiskPct = 1.5;
  const lessons: string[] = [];

  if (closed.length === 0) {
    lessons.push(
      'Chưa có lệnh giả lập nào đóng để tự học. Hãy bấm "AI Tự Quét & Mở Lệnh" hoặc tự vào vài lệnh mẫu rồi theo dõi kết quả ĐÚNG/SAI!'
    );
  } else {
    if (winRate < 42 && closed.length >= 3) {
      recommendedMinScore = 50;
      recommendedRiskPct = 1.0;
      lessons.push(
        `Tỷ lệ thắng hiện tại (${winRate}%) còn thấp → AI tự động nâng ngưỡng lọc điểm lên ≥ 50 và hạ rủi ro về 1%/lệnh để lọc bớt nhiễu.`
      );
    } else if (winRate >= 58 && profitFactor >= 1.4 && closed.length >= 4) {
      recommendedMinScore = 35;
      recommendedRiskPct = 1.5;
      lessons.push(
        `Chiến lược đang hiệu quả tốt (Win Rate ${winRate}%, Profit Factor ${profitFactor}) → Giữ nguyên kỷ luật SL/TP hiện tại.`
      );
    } else {
      recommendedMinScore = 40;
      lessons.push(
        `Đã học từ ${closed.length} lệnh đã đóng (Win Rate ${winRate}%, PF ${profitFactor}) → Ưu tiên các thiết lập có điểm ≥ 40 và R:R ≥ 1.5.`
      );
    }

    if (
      alignedWinRate !== null &&
      counterWinRate !== null &&
      alignedWinRate > counterWinRate + 10
    ) {
      recommendRequireMtfAligned = true;
      lessons.push(
        `Thuận xu hướng lớn thắng ${alignedWinRate}% (${aligned.length} lệnh) vượt trội ngược xu hướng ${counterWinRate}% (${counter.length} lệnh) → AI tự bật bộ lọc Bắt buộc đồng pha 2 khung.`
      );
    } else if (counterWinRate !== null && counterWinRate < 40 && counter.length >= 2) {
      recommendRequireMtfAligned = true;
      lessons.push(
        `Các lệnh ngược/lệch xu hướng lớn chỉ thắng ${counterWinRate}% → AI tự loại bỏ các tín hiệu ngược pha khung lớn.`
      );
    }

    if (
      highScoreWinRate !== null &&
      midScoreWinRate !== null &&
      highScoreWinRate > midScoreWinRate + 10
    ) {
      recommendedMinScore = Math.max(recommendedMinScore, 50);
      lessons.push(
        `Tín hiệu mạnh (≥50đ) thắng ${highScoreWinRate}% cao hơn vùng trung bình 30–49đ (${midScoreWinRate}%) → Nên kiên nhẫn chờ tín hiệu mạnh.`
      );
    }

    if (buyWinRate !== null && sellWinRate !== null && Math.abs(buyWinRate - sellWinRate) >= 20) {
      const better = buyWinRate > sellWinRate ? 'MUA (BUY)' : 'BÁN (SELL)';
      lessons.push(
        `Chiều ${better} đang cho tỷ lệ thắng cao hơn rõ rệt (BUY ${buyWinRate}% vs SELL ${sellWinRate}%).`
      );
    }
  }

  const recentLines = closed
    .slice(0, 8)
    .map(
      (t) =>
        `- ${t.symbol} ${t.direction} (${t.source === 'AI_AUTO' ? 'AI' : 'User'}, điểm ${t.score ?? '?'}, ${t.mtfAligned ? 'đồng pha' : 'lệch pha'}): ${t.status} (${t.pnlUsd >= 0 ? '+' : ''}$${t.pnlUsd.toFixed(2)})`
    )
    .join('\n');

  const promptSummary =
    closed.length === 0
      ? ''
      : [
          `Tổng lệnh đã đóng: ${closed.length} | Win Rate: ${winRate}% | Profit Factor: ${profitFactor}`,
          `Chiều MUA: ${buyWinRate !== null ? `${buyWinRate}% (${buys.length} lệnh)` : 'chưa có'} | Chiều BÁN: ${sellWinRate !== null ? `${sellWinRate}% (${sells.length} lệnh)` : 'chưa có'}`,
          `Thuận xu hướng lớn: ${alignedWinRate !== null ? `${alignedWinRate}% (${aligned.length} lệnh)` : 'chưa có'} | Lệch/ngược xu hướng: ${counterWinRate !== null ? `${counterWinRate}% (${counter.length} lệnh)` : 'chưa có'}`,
          `Bộ lọc AI tự điều chỉnh: ngưỡng điểm tối thiểu ≥ ${recommendedMinScore}, bắt buộc đồng pha = ${recommendRequireMtfAligned ? 'CÓ' : 'KHÔNG'}, rủi ro khuyến nghị = ${recommendedRiskPct}%.`,
          'Bài học rút ra:',
          ...lessons.map((l) => `- ${l}`),
          recentLines ? `8 lệnh gần nhất:\n${recentLines}` : '',
        ]
          .filter(Boolean)
          .join('\n');

  return {
    closedCount: closed.length,
    winRate,
    profitFactor,
    buyWinRate,
    buyCount: buys.length,
    sellWinRate,
    sellCount: sells.length,
    alignedWinRate,
    alignedCount: aligned.length,
    counterWinRate,
    counterCount: counter.length,
    highScoreWinRate,
    highScoreCount: highScore.length,
    midScoreWinRate,
    midScoreCount: midScore.length,
    recommendedMinScore,
    recommendRequireMtfAligned,
    recommendedRiskPct,
    lessons,
    promptSummary,
  };
}

export function loadCompletedLessons(): string[] {
  try {
    const raw = localStorage.getItem(LESSON_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function saveCompletedLessons(ids: string[]): void {
  try {
    localStorage.setItem(LESSON_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function loadAISettings(): LocalAISettings {
  try {
    const raw = localStorage.getItem(AI_KEY);
    if (raw) return JSON.parse(raw) as LocalAISettings;
  } catch {
    // ignore
  }
  return {
    provider: 'gemini',
    apiKey: '',
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  };
}

export function saveAISettings(settings: LocalAISettings): void {
  try {
    localStorage.setItem(AI_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function formatPrice(val: number | undefined | null, digits = 2): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
