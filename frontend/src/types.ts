export interface MarketCategory {
  id: string;
  label: string;
  icon: string;
}

export interface SymbolItem {
  name: string;
  short: string;
  category: string;
  description: string;
  digits?: number;
}

export interface SymbolsResponse {
  connected: boolean;
  source: string;
  categories: MarketCategory[];
  symbols: SymbolItem[];
}

export interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface LinePoint {
  time: number;
  value: number;
  color?: string;
}

export interface ChartTrendline {
  kind: 'uptrend' | 'downtrend' | string;
  label: string;
  color: string;
  broken: boolean;
  points: Array<{ time: number; value: number }>;
}

export interface ChartMarker {
  time: number;
  position: 'aboveBar' | 'belowBar';
  color: string;
  shape: 'circle' | 'arrowUp' | 'arrowDown';
  text: string;
  kind: 'swing' | 'signal' | string;
}

export type MarketState = 'REGULAR' | 'PRE' | 'POST' | 'BREAK' | 'CLOSED';

export interface TickData {
  symbol: string;
  bid: number;
  ask: number;
  digits: number;
  point?: number;
  spread_points?: number;
  spread_price?: number;
  tick_value?: number;
  tick_size?: number;
  time?: number;
  market_state?: MarketState | null;
  ext_price?: number | null;
  change_pct?: number | null;
  delay_min?: number;
  next_open?: number | null;
}

export interface SRLevel {
  price: number;
  touches?: number;
  distance_atr?: number;
  strength?: string;
}

export interface TradePlan {
  active: boolean;
  direction?: 'BUY' | 'SELL';
  entry?: number;
  sl?: number;
  tp1?: number;
  tp2?: number;
  rr1?: number;
  rr2?: number;
  sizing?: {
    lots: number;
    risk_usd: number;
    risk_pct: number;
  };
  note?: string;
}

export interface AnalysisReason {
  type?: 'bullish' | 'bearish' | 'warning' | 'neutral' | string;
  text: string;
}

export interface DetectedPattern {
  code?: string;
  name?: string;
  label?: string;
  bias: string;
  score?: number;
}

export interface AnalysisData {
  symbol: string;
  entry_tf: string;
  trend_tf: string;
  tick: TickData;
  session: {
    code: string;
    name: string;
    note?: string;
    vn_time?: string;
  };
  verdict: 'STRONG_BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG_SELL';
  verdict_label: string;
  score: number;
  mtf_aligned: boolean;
  counter_trend: boolean;
  beginner_summary: {
    headline: string;
    steps: string[];
    aligned: boolean;
  };
  breakdown: Record<
    string,
    {
      score: number;
      max: number;
      label: string;
    }
  >;
  htf: {
    tf: string;
    bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    bias_label: string;
    score: number;
  };
  indicators: {
    ema20: number;
    ema50: number;
    ema200: number;
    rsi: number;
    macd: number;
    macd_signal: number;
    macd_hist: number;
    atr: number;
    dist_ema20_atr: number;
  };
  support_resistance: {
    supports: SRLevel[];
    resistances: SRLevel[];
  };
  patterns: DetectedPattern[];
  reasons: Array<AnalysisReason | string>;
  trade_plan: TradePlan;
  chart_meta: {
    bars_count: number;
    span_hours: number;
    span_days: number;
    first_time_vn: string;
    last_time_vn: string;
    span_text: string;
  };
  chart: {
    candles: CandlePoint[];
    ema20: LinePoint[];
    ema50: LinePoint[];
    ema200: LinePoint[];
    rsi: LinePoint[];
    macd_hist: LinePoint[];
    trendlines?: ChartTrendline[];
    markers?: ChartMarker[];
    ema_explain?: string;
  };
}

export interface AnalysisResponse {
  connected: boolean;
  active_source: string;
  provider_label: string;
  market_closed: boolean;
  source_note: string;
  is_demo: boolean;
  analysis: AnalysisData | null;
}

export interface ScanItem {
  symbol: string;
  short: string;
  category: string;
  description: string;
  bid?: number;
  ask?: number;
  digits?: number;
  verdict?: string;
  verdict_label?: string;
  score: number;
  htf_bias?: string;
  htf_label?: string;
  rsi?: number;
  atr?: number;
  mtf_aligned?: boolean;
  market_closed?: boolean;
  headline?: string;
  ok: boolean;
  error?: string;
}

export interface ScanResponse {
  category: string;
  entry_tf: string;
  trend_tf: string;
  items: ScanItem[];
}

export interface AIReportPayload {
  mode: string;
  provider: string;
  model: string;
  generated_at_vn: string;
  markdown: string;
  llm_used: boolean;
  hint?: string;
}

export interface AIResponse {
  symbol: string;
  entry_tf: string;
  trend_tf: string;
  score: number;
  verdict_label: string;
  ai: AIReportPayload;
}

export interface BacktestTrade {
  id: number;
  direction: 'BUY' | 'SELL';
  signal_label: string;
  score: number;
  entry_time_vn: string;
  exit_time_vn: string;
  entry: number;
  sl: number;
  tp: number;
  exit_price: number;
  outcome: 'WIN' | 'LOSS' | 'OPEN';
  pnl: number;
  pnl_r: number;
  balance_after: number;
}

export interface BacktestResponse {
  symbol: string;
  digits: number;
  entry_tf: string;
  trend_tf: string;
  params: {
    initial_balance: number;
    risk_pct: number;
    min_score: number;
    tp_rr: number;
    breakeven_win_rate: number;
  };
  summary: {
    initial_balance: number;
    final_balance: number;
    net_pnl: number;
    net_pnl_pct: number;
    total_trades: number;
    closed_trades: number;
    wins: number;
    losses: number;
    win_rate: number;
    profit_factor: number;
    max_drawdown_pct: number;
    span_start_vn: string;
    span_end_vn: string;
    buy_stats: { total: number; wins: number };
    sell_stats: { total: number; wins: number };
  };
  auto_analysis: {
    grade: string;
    tone: 'bullish' | 'bearish' | 'neutral';
    insights: string[];
  };
  equity_curve: Array<{ trade_no: number; time_vn: string; equity: number }>;
  trades: BacktestTrade[];
}

export interface SymbolModelMetrics {
  trades: number;
  wins: number;
  losses: number;
  win_rate: number;
  net_pnl: number;
  net_pnl_pct: number;
  profit_factor: number;
  max_drawdown_pct: number;
  expectancy_r: number;
  fitness?: number;
}

export interface SymbolLearnedRules {
  min_score: number;
  tp_rr: number;
  direction_mode: 'BUY_ONLY' | 'SELL_ONLY' | 'BOTH';
  require_mtf_aligned: boolean;
  avoid_rsi_extreme: boolean;
  recommended_risk_pct: number;
}

export interface SymbolCandidateRow {
  rank: number;
  min_score: number;
  tp_rr: number;
  direction_mode: string;
  require_mtf_aligned: boolean;
  avoid_rsi_extreme: boolean;
  train_trades: number;
  train_win_rate: number;
  train_pnl_pct: number;
  train_pf: number;
  test_trades: number;
  test_win_rate: number;
  test_pnl_pct: number;
  test_pf: number;
}

export interface SymbolOOSTrade {
  id: number;
  direction: 'BUY' | 'SELL';
  score: number;
  mtf_aligned: boolean;
  rsi: number;
  entry_time_vn: string;
  exit_time_vn: string;
  entry: number;
  sl: number;
  tp: number;
  exit_price: number;
  outcome: 'WIN' | 'LOSS';
  pnl_r: number;
  pnl: number;
}

export interface SymbolLearnedModel {
  symbol: string;
  digits: number;
  entry_tf: string;
  trend_tf: string;
  trained_at_vn: string;
  bars_used: number;
  candidates_tested: number;
  train_span_vn: string;
  test_span_vn: string;
  verdict: 'VERIFIED_EDGE' | 'MODERATE' | 'NEEDS_CAUTION';
  verdict_label: string;
  learned_rules: SymbolLearnedRules;
  train_metrics: SymbolModelMetrics;
  test_metrics: SymbolModelMetrics;
  baseline_test_metrics: SymbolModelMetrics;
  insights: string[];
  top_candidates: SymbolCandidateRow[];
  oos_trades: SymbolOOSTrade[];
}

export type AIProviderId = 'gemini' | 'claude' | 'openai' | 'groq' | 'deepseek' | 'custom';

export interface LocalAISettings {
  provider: AIProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface LocalPaperTrade {
  id: string;
  symbol: string;
  direction: 'BUY' | 'SELL';
  entryPrice: number;
  currentPrice: number;
  sl: number;
  tp1: number;
  riskUsd: number;
  qty: number;
  digits: number;
  status: 'OPEN' | 'WIN' | 'LOSS' | 'CLOSED';
  pnlUsd: number;
  pnlPct: number;
  openedAt: string;
  closedAt?: string;
  note: string;
  score?: number;
  source?: 'USER' | 'AI_AUTO';
  mtfAligned?: boolean;
  counterTrend?: boolean;
  rsiAtEntry?: number;
  htfBias?: string;
}

export interface LocalPaperPortfolio {
  initialBalance: number;
  cashBalance: number;
  trades: LocalPaperTrade[];
}

export interface AutoPlanItem {
  symbol: string;
  short: string;
  category: string;
  direction: 'BUY' | 'SELL';
  entry: number;
  sl: number;
  tp1: number;
  tp2?: number | null;
  digits: number;
  score: number;
  verdict_label: string;
  mtf_aligned: boolean;
  counter_trend: boolean;
  rsi: number;
  htf_bias: string;
  entry_tf: string;
  trend_tf: string;
  headline: string;
}

export interface AutoPlanResponse {
  scanned_count: number;
  qualified_count: number;
  plans: AutoPlanItem[];
}

export interface SelfLearningStats {
  closedCount: number;
  winRate: number;
  profitFactor: number;
  buyWinRate: number | null;
  buyCount: number;
  sellWinRate: number | null;
  sellCount: number;
  alignedWinRate: number | null;
  alignedCount: number;
  counterWinRate: number | null;
  counterCount: number;
  highScoreWinRate: number | null;
  highScoreCount: number;
  midScoreWinRate: number | null;
  midScoreCount: number;
  recommendedMinScore: number;
  recommendRequireMtfAligned: boolean;
  recommendedRiskPct: number;
  lessons: string[];
  promptSummary: string;
}
