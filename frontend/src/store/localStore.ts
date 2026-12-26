import type { LocalAISettings, LocalPaperPortfolio, LocalPaperTrade, TickData } from '../types';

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

export function openPaperTrade(
  portfolio: LocalPaperPortfolio,
  params: {
    symbol: string;
    direction: 'BUY' | 'SELL';
    entryPrice: number;
    sl: number;
    tp1: number;
    riskPct: number;
    digits: number;
    note: string;
    score?: number;
  }
): LocalPaperPortfolio {
  const equity = computePortfolioStats(portfolio).equity;
  const riskUsd = Math.max(10, (equity * params.riskPct) / 100);
  const stopDist = Math.abs(params.entryPrice - params.sl);
  const safeDist = stopDist > 0 ? stopDist : Math.max(params.entryPrice * 0.01, 0.01);
  // Position quantity sized so hitting SL loses ~riskUsd
  const qty = Number((riskUsd / safeDist).toFixed(4));

  const trade: LocalPaperTrade = {
    id: `PT-${Date.now().toString(36).toUpperCase().slice(-6)}`,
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
