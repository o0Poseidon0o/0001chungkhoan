import type {
  AIReportPayload,
  AIResponse,
  AnalysisResponse,
  AutoPlanResponse,
  BacktestResponse,
  LocalAISettings,
  ScanResponse,
  SymbolLearnedModel,
  SymbolsResponse,
  TickData,
} from './types';

const API_BASE = import.meta.env.VITE_API_BASE || '';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${url}`, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) msg = String(body.detail);
    } catch {
      // ignore json parse failure
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function getSymbols(category = 'all', q = ''): Promise<SymbolsResponse> {
  const params = new URLSearchParams({ category, q });
  return fetchJson<SymbolsResponse>(`/api/symbols?${params.toString()}`);
}

export function getAnalysis(params: {
  symbol: string;
  entry_tf: string;
  trend_tf: string;
  balance: number;
  risk_pct: number;
  demo?: boolean;
  scenario?: string;
}): Promise<AnalysisResponse> {
  const qs = new URLSearchParams({
    symbol: params.symbol,
    entry_tf: params.entry_tf,
    trend_tf: params.trend_tf,
    balance: String(params.balance),
    risk_pct: String(params.risk_pct),
    source: params.demo ? 'demo' : 'public_spot',
    demo: params.demo ? 'true' : 'false',
    scenario: params.scenario || 'uptrend',
  });
  return fetchJson<AnalysisResponse>(`/api/analysis?${qs.toString()}`);
}

export function scanCategory(
  category: string,
  entry_tf: string,
  trend_tf: string
): Promise<ScanResponse> {
  const qs = new URLSearchParams({ category, entry_tf, trend_tf });
  return fetchJson<ScanResponse>(`/api/scan?${qs.toString()}`);
}

export function runBacktestApi(params: {
  symbol: string;
  entry_tf: string;
  trend_tf: string;
  balance: number;
  risk_pct: number;
  min_score: number;
  tp_rr: number;
  demo?: boolean;
}): Promise<BacktestResponse> {
  const qs = new URLSearchParams({
    symbol: params.symbol,
    entry_tf: params.entry_tf,
    trend_tf: params.trend_tf,
    balance: String(params.balance),
    risk_pct: String(params.risk_pct),
    min_score: String(params.min_score),
    tp_rr: String(params.tp_rr),
    source: params.demo ? 'demo' : 'public_spot',
    demo: params.demo ? 'true' : 'false',
  });
  return fetchJson<BacktestResponse>(`/api/backtest?${qs.toString()}`);
}

export function askAIAnalysis(params: {
  symbol: string;
  entry_tf: string;
  trend_tf: string;
  balance: number;
  risk_pct: number;
  question?: string;
  demo?: boolean;
  aiSettings?: LocalAISettings | null;
  learningContext?: string;
}): Promise<AIResponse> {
  return fetchJson<AIResponse>('/api/ai/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      symbol: params.symbol,
      entry_tf: params.entry_tf,
      trend_tf: params.trend_tf,
      balance: params.balance,
      risk_pct: params.risk_pct,
      source: params.demo ? 'demo' : 'public_spot',
      demo: Boolean(params.demo),
      question: params.question || null,
      ai_provider: params.aiSettings?.apiKey ? params.aiSettings.provider : null,
      ai_api_key: params.aiSettings?.apiKey || null,
      ai_model: params.aiSettings?.apiKey ? params.aiSettings.model : null,
      ai_base_url: params.aiSettings?.apiKey ? params.aiSettings.baseUrl : null,
      learning_context: params.learningContext || null,
    }),
  });
}

export function testAIConnectionApi(
  settings: LocalAISettings
): Promise<{ ok: boolean; provider?: string; model?: string; message: string }> {
  return fetchJson('/api/ai/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ai_provider: settings.provider,
      ai_api_key: settings.apiKey,
      ai_model: settings.model,
      ai_base_url: settings.baseUrl,
    }),
  });
}

export function reviewJournalWithAI(
  journalSummary: string,
  aiSettings?: LocalAISettings | null
): Promise<{ ai: AIReportPayload }> {
  return fetchJson('/api/ai/review-journal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      journal_summary: journalSummary,
      ai_provider: aiSettings?.apiKey ? aiSettings.provider : null,
      ai_api_key: aiSettings?.apiKey || null,
      ai_model: aiSettings?.apiKey ? aiSettings.model : null,
      ai_base_url: aiSettings?.apiKey ? aiSettings.baseUrl : null,
    }),
  });
}

export function getAutoPaperPlans(params: {
  category: string;
  entry_tf: string;
  trend_tf: string;
  max_trades: number;
  min_score: number;
  require_mtf_aligned: boolean;
  exclude_symbols: string[];
  risk_pct: number;
  balance: number;
}): Promise<AutoPlanResponse> {
  return fetchJson<AutoPlanResponse>('/api/paper/auto-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export function trainSymbolAI(params: {
  symbol: string;
  entry_tf: string;
  trend_tf: string;
  direction_pref?: 'auto' | 'BUY_ONLY' | 'BOTH';
  demo?: boolean;
}): Promise<SymbolLearnedModel> {
  return fetchJson<SymbolLearnedModel>('/api/ai/train-symbol', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      symbol: params.symbol,
      entry_tf: params.entry_tf,
      trend_tf: params.trend_tf,
      direction_pref: params.direction_pref || 'auto',
      demo: Boolean(params.demo),
    }),
  });
}

export function getLiveTick(symbol: string, demo = false): Promise<TickData> {
  const qs = new URLSearchParams({
    symbol,
    source: demo ? 'demo' : 'public_spot',
  });
  return fetchJson<TickData>(`/api/tick?${qs.toString()}`);
}

export async function getBatchQuotes(symbols: string[]): Promise<Record<string, TickData>> {
  if (!symbols.length) return {};
  const qs = new URLSearchParams({ symbols: symbols.join(',') });
  const data = await fetchJson<{ quotes: Record<string, TickData> }>(`/api/quotes?${qs.toString()}`);
  return data.quotes || {};
}
