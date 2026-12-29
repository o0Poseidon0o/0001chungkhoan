import type {
  AnalysisData,
  LocalAISettings,
  LocalPaperPortfolio,
  LocalPaperTrade,
  SelfLearningStats,
  SymbolLearnedModel,
  TickData,
} from '../types';

const PAPER_KEY = 'stocksense_paper_portfolio_v1';
const LESSON_KEY = 'stocksense_completed_lessons_v1';
const AI_KEY = 'stocksense_ai_settings_v1';
const SYMBOL_MODELS_KEY = 'stocksense_symbol_models_v1';

const VIEW_MODE_KEY = 'stocksense_view_mode_v1';

export type ViewMode = 'simple' | 'pro';

export function loadViewMode(): ViewMode {
  try {
    return localStorage.getItem(VIEW_MODE_KEY) === 'pro' ? 'pro' : 'simple';
  } catch {
    return 'simple';
  }
}

export function saveViewMode(mode: ViewMode): void {
  try {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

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
 * AI Self-Learning Engine (Supports both Per-Symbol Focused Learning and Portfolio-Wide Learning):
 * Merges a symbol's Walk-Forward trained model (70% Train -> 30% Unseen Test) with real live
 * closed paper trades on that exact symbol (or portfolio-wide when focusSymbol is omitted).
 */
export function computeSelfLearningStats(
  portfolio: LocalPaperPortfolio,
  focusSymbol?: string,
  symbolModel?: SymbolLearnedModel | null
): SelfLearningStats {
  const normFocus = focusSymbol ? focusSymbol.toUpperCase().trim() : '';
  const allClosed = portfolio.trades.filter((t) => t.status !== 'OPEN');
  const closed = normFocus
    ? allClosed.filter((t) => t.symbol.toUpperCase() === normFocus)
    : allClosed;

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

  let recommendedMinScore = symbolModel?.learned_rules.min_score ?? 35;
  let recommendRequireMtfAligned = symbolModel?.learned_rules.require_mtf_aligned ?? false;
  let recommendedRiskPct = symbolModel?.learned_rules.recommended_risk_pct ?? 1.5;
  const lessons: string[] = [];

  if (symbolModel) {
    lessons.push(...symbolModel.insights.slice(0, 2));
  }

  if (closed.length === 0 && !symbolModel) {
    lessons.push(
      normFocus
        ? `Chưa huấn luyện AI cho riêng ${normFocus}. Hãy bấm "Huấn luyện AI Tự Học cho ${normFocus}" để AI tự thử nghiệm trên 70% lịch sử và kiểm chứng mù trên 30% dữ liệu mới ngay lập tức!`
        : 'Chưa có dữ liệu tự học. Hãy chọn 1 mã bạn quan tâm và bấm Huấn luyện AI Tự Học hoặc mở lệnh giả lập để AI tích lũy kinh nghiệm.'
    );
  } else if (closed.length > 0) {
    if (winRate < 42 && closed.length >= 3) {
      recommendedMinScore = Math.max(recommendedMinScore, 50);
      recommendedRiskPct = Math.min(recommendedRiskPct, 1.0);
      lessons.push(
        `Lệnh giả lập thực tế${normFocus ? ` trên ${normFocus}` : ''} đạt Win Rate ${winRate}% (${closed.length} lệnh) → AI tự nâng ngưỡng điểm lên ≥ ${recommendedMinScore} và hạ rủi ro xuống ${recommendedRiskPct}%.`
      );
    } else if (winRate >= 58 && profitFactor >= 1.4 && closed.length >= 3) {
      lessons.push(
        `Lệnh giả lập thực tế${normFocus ? ` trên ${normFocus}` : ''} đang rất tốt (Win Rate ${winRate}%, PF ${profitFactor}) → Tiếp tục duy trì kỷ luật hiện tại.`
      );
    } else {
      lessons.push(
        `Đã tích lũy ${closed.length} lệnh giả lập thực tế${normFocus ? ` trên ${normFocus}` : ''} (Win Rate ${winRate}%, PF ${profitFactor}).`
      );
    }

    if (
      alignedWinRate !== null &&
      counterWinRate !== null &&
      alignedWinRate > counterWinRate + 10
    ) {
      recommendRequireMtfAligned = true;
      lessons.push(
        `Thuận xu hướng lớn thắng ${alignedWinRate}% vượt trội ngược pha ${counterWinRate}% → Bật lọc đồng pha 2 khung.`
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

  const modelPart = symbolModel
    ? [
        `HỒ SƠ AI TỰ HỌC RIÊNG CHO MÃ ${symbolModel.symbol} (${symbolModel.entry_tf}/${symbolModel.trend_tf}, huấn luyện lúc ${symbolModel.trained_at_vn}):`,
        `- Đánh giá kiểm chứng mù 30% dữ liệu mới: ${symbolModel.verdict_label}`,
        `- Quy tắc AI tối ưu riêng cho ${symbolModel.symbol}: Chiều=${symbolModel.learned_rules.direction_mode}, Điểm≥${symbolModel.learned_rules.min_score}, R:R=1:${symbolModel.learned_rules.tp_rr}, Đồng pha=${symbolModel.learned_rules.require_mtf_aligned ? 'CÓ' : 'KHÔNG'}, Né RSI cực đoan=${symbolModel.learned_rules.avoid_rsi_extreme ? 'CÓ' : 'KHÔNG'}, Rủi ro=${symbolModel.learned_rules.recommended_risk_pct}%.`,
        `- Kết quả Train 70%: ${symbolModel.train_metrics.win_rate}% WR, ${symbolModel.train_metrics.net_pnl_pct >= 0 ? '+' : ''}${symbolModel.train_metrics.net_pnl_pct}% (${symbolModel.train_metrics.trades} lệnh).`,
        `- Kết quả Test mù 30% dữ liệu mới: ${symbolModel.test_metrics.win_rate}% WR, ${symbolModel.test_metrics.net_pnl_pct >= 0 ? '+' : ''}${symbolModel.test_metrics.net_pnl_pct}%, PF=${symbolModel.test_metrics.profit_factor} (${symbolModel.test_metrics.trades} lệnh) vs Mặc định ${symbolModel.baseline_test_metrics.net_pnl_pct >= 0 ? '+' : ''}${symbolModel.baseline_test_metrics.net_pnl_pct}%.`,
      ].join('\n')
    : '';

  const livePart =
    closed.length > 0
      ? [
          `LỊCH SỬ LỆNH GIẢ LẬP LIVE${normFocus ? ` RIÊNG MÃ ${normFocus}` : ''}: ${closed.length} lệnh đã đóng | Win Rate: ${winRate}% | Profit Factor: ${profitFactor}`,
          recentLines ? `Các lệnh gần nhất:\n${recentLines}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : '';

  const promptSummary = [modelPart, livePart].filter(Boolean).join('\n\n');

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

export interface SymbolAIDecision {
  action: 'APPROVE_BUY' | 'APPROVE_SELL' | 'WAIT';
  badge: string;
  reasons: string[];
  suggestedTp1?: number;
  suggestedSl?: number;
  suggestedEntry?: number;
  recommendedRiskPct: number;
  tpRr: number;
}

export function evaluateSymbolDecision(
  analysis: AnalysisData,
  model: SymbolLearnedModel | null | undefined,
  liveStats: SelfLearningStats
): SymbolAIDecision {
  const digits = analysis.tick.digits ?? 2;
  const rules = model?.learned_rules;
  const minScore = rules ? Math.max(rules.min_score, liveStats.closedCount >= 3 && liveStats.winRate < 42 ? 50 : rules.min_score) : liveStats.recommendedMinScore;
  const tpRr = rules?.tp_rr ?? 1.5;
  const dirMode = rules?.direction_mode ?? (analysis.symbol.toUpperCase().endsWith('.VN') ? 'BUY_ONLY' : 'BOTH');
  const reqMtf = rules?.require_mtf_aligned ?? liveStats.recommendRequireMtfAligned;
  const avoidRsi = rules?.avoid_rsi_extreme ?? true;
  const riskPct = rules?.recommended_risk_pct ?? liveStats.recommendedRiskPct;

  const reasons: string[] = [];
  const score = analysis.score;
  const dir: 'BUY' | 'SELL' = score >= 0 ? 'BUY' : 'SELL';

  let blocked = false;

  if (Math.abs(score) < minScore) {
    blocked = true;
    reasons.push(`Điểm hiện tại (${score >= 0 ? '+' : ''}${score}đ) chưa đạt ngưỡng AI tự học riêng mã này (cần ≥ ${minScore}đ).`);
  } else {
    reasons.push(`Điểm tín hiệu (${score >= 0 ? '+' : ''}${score}đ) đạt chuẩn tự học ≥ ${minScore}đ.`);
  }

  if (dirMode === 'BUY_ONLY' && dir === 'SELL') {
    blocked = true;
    reasons.push(`Hồ sơ tự học ${analysis.symbol} chỉ cho phép chiều MUA (chuẩn cổ phiếu cơ sở) — bỏ qua tín hiệu BÁN.`);
  } else if (dirMode === 'SELL_ONLY' && dir === 'BUY') {
    blocked = true;
    reasons.push(`Hồ sơ tự học ${analysis.symbol} chỉ ưu tiên chiều BÁN theo xu hướng giảm chủ đạo — bỏ qua tín hiệu MUA.`);
  }

  if (reqMtf && !analysis.mtf_aligned) {
    blocked = true;
    reasons.push(`Khung vào lệnh (${analysis.entry_tf}) chưa đồng pha với xu hướng chính (${analysis.trend_tf}) — quy tắc tự học yêu cầu đồng pha.`);
  } else if (analysis.mtf_aligned) {
    reasons.push(`Đồng pha đẹp giữa khung ${analysis.entry_tf} và khung lớn ${analysis.trend_tf}.`);
  }

  if (avoidRsi) {
    if (dir === 'BUY' && analysis.indicators.rsi > 72) {
      blocked = true;
      reasons.push(`RSI = ${analysis.indicators.rsi.toFixed(1)} đang quá mua (>72) — quy tắc tự học chặn mua đuổi.`);
    } else if (dir === 'SELL' && analysis.indicators.rsi < 28) {
      blocked = true;
      reasons.push(`RSI = ${analysis.indicators.rsi.toFixed(1)} đang quá bán (<28) — quy tắc tự học chặn bán đuổi.`);
    }
  }

  if (model && model.verdict === 'NEEDS_CAUTION') {
    reasons.push(`⚠️ Lưu ý: trên 30% dữ liệu kiểm chứng mù, ${analysis.symbol} đang khó đoán — chỉ nên thử bằng tiền ảo với rủi ro nhỏ ${riskPct}%.`);
  }

  const entry = dir === 'BUY' ? analysis.tick.ask : analysis.tick.bid;
  const atr = Math.max(analysis.indicators.atr || entry * 0.015, entry * 0.004);
  const slDist = atr * 1.5;
  const suggestedSl = Number((dir === 'BUY' ? Math.max(entry - slDist, 0.01) : entry + slDist).toFixed(digits));
  const suggestedTp1 = Number((dir === 'BUY' ? entry + slDist * tpRr : Math.max(entry - slDist * tpRr, 0.01)).toFixed(digits));

  if (blocked) {
    return {
      action: 'WAIT',
      badge: '⛔ AI TỰ HỌC KHUYÊN ĐỨNG NGOÀI',
      reasons,
      suggestedEntry: entry,
      suggestedSl,
      suggestedTp1,
      recommendedRiskPct: riskPct,
      tpRr,
    };
  }

  return {
    action: dir === 'BUY' ? 'APPROVE_BUY' : 'APPROVE_SELL',
    badge: dir === 'BUY' ? `✅ AI TỰ HỌC ĐỀ XUẤT MUA (R:R 1:${tpRr})` : `✅ AI TỰ HỌC ĐỀ XUẤT BÁN (R:R 1:${tpRr})`,
    reasons,
    suggestedEntry: entry,
    suggestedSl,
    suggestedTp1,
    recommendedRiskPct: riskPct,
    tpRr,
  };
}

export function loadSymbolModels(): Record<string, SymbolLearnedModel> {
  try {
    const raw = localStorage.getItem(SYMBOL_MODELS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, SymbolLearnedModel>) : {};
  } catch {
    return {};
  }
}

export function saveSymbolModel(model: SymbolLearnedModel): Record<string, SymbolLearnedModel> {
  const all = loadSymbolModels();
  const key = model.symbol.toUpperCase().trim();
  const next = { ...all, [key]: model };
  try {
    localStorage.setItem(SYMBOL_MODELS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
  return next;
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
