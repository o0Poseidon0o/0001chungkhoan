import { useMemo, useState } from 'react';
import {
  Briefcase,
  FlaskConical,
  GraduationCap,
  KeyRound,
  LineChart,
  ShieldCheck,
} from 'lucide-react';
import { AcademyHub } from './components/AcademyHub';
import { AISettingsModal } from './components/AISettingsModal';
import { BacktestLab } from './components/BacktestLab';
import { MarketLab } from './components/MarketLab';
import { PaperTradingLab } from './components/PaperTradingLab';
import {
  closePaperTradeManual,
  computePortfolioStats,
  computeSelfLearningStats,
  loadAISettings,
  loadCompletedLessons,
  loadPortfolio,
  loadSymbolModels,
  loadViewMode,
  openPaperTrade,
  resetPortfolio,
  saveAISettings,
  saveCompletedLessons,
  saveSymbolModel,
  saveViewMode,
  syncPortfolioWithQuotes,
  type OpenTradeInput,
  type ViewMode,
} from './store/localStore';
import type {
  LocalAISettings,
  LocalPaperPortfolio,
  SymbolLearnedModel,
  TickData,
} from './types';

type TabId = 'market' | 'academy' | 'paper' | 'backtest';

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('market');
  const [symbol, setSymbol] = useState<string>('FPT.VN');
  const [portfolio, setPortfolio] = useState<LocalPaperPortfolio>(() => loadPortfolio());
  const [completedLessons, setCompletedLessons] = useState<string[]>(() => loadCompletedLessons());
  const [aiSettings, setAiSettings] = useState<LocalAISettings>(() => loadAISettings());
  const [symbolModels, setSymbolModels] = useState<Record<string, SymbolLearnedModel>>(() =>
    loadSymbolModels()
  );
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadViewMode());
  const simple = viewMode === 'simple';
  const [showAIModal, setShowAIModal] = useState<boolean>(false);

  const activeSymbolModel = symbolModels[symbol.toUpperCase()] ?? null;
  const stats = useMemo(() => computePortfolioStats(portfolio), [portfolio]);
  const symbolSelfLearning = useMemo(
    () => computeSelfLearningStats(portfolio, symbol, activeSymbolModel),
    [portfolio, symbol, activeSymbolModel]
  );

  const handleViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    saveViewMode(mode);
    if (mode === 'simple' && activeTab === 'backtest') setActiveTab('market');
  };

  const handleCompleteLesson = (id: string) => {
    if (completedLessons.includes(id)) return;
    const next = [...completedLessons, id];
    setCompletedLessons(next);
    saveCompletedLessons(next);
  };

  const handleSaveAISettings = (next: LocalAISettings) => {
    setAiSettings(next);
    saveAISettings(next);
  };

  const handleModelTrained = (model: SymbolLearnedModel) => {
    setSymbolModels(saveSymbolModel(model));
  };

  const handleOpenPaperTrade = (params: OpenTradeInput) => {
    setPortfolio((prev) => openPaperTrade(prev, params));
  };

  const handleSyncQuotes = (quotes: Record<string, TickData>) => {
    setPortfolio((prev) => syncPortfolioWithQuotes(prev, quotes));
  };

  const handleCloseTrade = (id: string) => {
    setPortfolio((prev) => closePaperTradeManual(prev, id));
  };

  const handleResetPortfolio = (initialBalance: number) => {
    setPortfolio(resetPortfolio(initialBalance));
  };

  const navItems: Array<{ id: TabId; label: string; icon: typeof LineChart; badge?: string }> = [
    { id: 'market', label: simple ? 'Xem thị trường' : 'Biểu Đồ & AI', icon: LineChart },
    {
      id: 'academy',
      label: simple ? 'Học cơ bản' : 'Học Viện & Từ Điển',
      icon: GraduationCap,
      badge: `${completedLessons.length}/6`,
    },
    {
      id: 'paper',
      label: simple ? 'Tập mua bán' : 'Giả Lập & AI Tự Học',
      icon: Briefcase,
      badge: stats.openCount > 0 ? `${stats.openCount}` : undefined,
    },
    { id: 'backtest', label: 'Kiểm Chứng Backtest', icon: FlaskConical },
  ];
  const visibleNavItems = simple ? navItems.filter((item) => item.id !== 'backtest') : navItems;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-sky-500 font-black text-slate-950 shadow-lg shadow-emerald-500/20">
              SS
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-white sm:text-base">
                StockSense Academy
              </h1>
              <p className="text-[11px] text-slate-400">
                {simple
                  ? 'Học chứng khoán bằng tiền ảo'
                  : 'Học & Thực Hành Chứng Khoán Thông Minh (VN • Mỹ • Crypto • AI Tự Học 1 Mã)'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <nav className="flex flex-wrap items-center gap-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium transition ${
                      active
                        ? 'bg-emerald-500 text-slate-950 font-bold shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                          active ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-emerald-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div
              role="group"
              aria-label="Chế độ hiển thị"
              className="flex rounded-xl border border-slate-700 p-0.5 text-xs"
            >
              {(['simple', 'pro'] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={viewMode === mode}
                  onClick={() => handleViewMode(mode)}
                  className={`rounded-lg px-3 py-1.5 font-medium ${
                    viewMode === mode ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {mode === 'simple' ? 'Dễ hiểu' : 'Chuyên sâu'}
                </button>
              ))}
            </div>

            {!simple && <button
              onClick={() => setShowAIModal(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                aiSettings.apiKey
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                  : 'border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              {aiSettings.apiKey
                ? `AI: ${aiSettings.provider.toUpperCase()}`
                : 'API Gemini / Claude'}
            </button>}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6">
        {activeTab === 'market' && (
          <MarketLab
            simple={simple}
            equity={stats.equity}
            onGoToPaper={() => setActiveTab('paper')}
            symbol={symbol}
            onSymbolChange={setSymbol}
            aiSettings={aiSettings}
            onOpenAIModal={() => setShowAIModal(true)}
            symbolModel={activeSymbolModel}
            onModelTrained={handleModelTrained}
            selfLearning={symbolSelfLearning}
            onOpenPaperTrade={handleOpenPaperTrade}
          />
        )}

        {activeTab === 'academy' && (
          <AcademyHub
            completedIds={completedLessons}
            onCompleteLesson={handleCompleteLesson}
            onPracticeSymbol={(sym) => {
              setSymbol(sym);
              setActiveTab('market');
            }}
          />
        )}

        {activeTab === 'paper' && (
          <PaperTradingLab
            simple={simple}
            onGoToMarket={() => setActiveTab('market')}
            activeSymbol={symbol}
            onActiveSymbolChange={setSymbol}
            symbolModels={symbolModels}
            onModelTrained={handleModelTrained}
            portfolio={portfolio}
            aiSettings={aiSettings}
            onOpenAIModal={() => setShowAIModal(true)}
            onOpenPaperTrade={handleOpenPaperTrade}
            onSyncQuotes={handleSyncQuotes}
            onCloseTrade={handleCloseTrade}
            onReset={handleResetPortfolio}
            onSelectSymbol={(sym) => {
              setSymbol(sym);
              setActiveTab('market');
            }}
          />
        )}

        {activeTab === 'backtest' && <BacktestLab defaultSymbol={symbol} />}
      </main>

      {/* Global AI Key Modal (Gemini, Claude, OpenAI, Groq, DeepSeek, OpenRouter) */}
      <AISettingsModal
        open={showAIModal}
        settings={aiSettings}
        onSave={handleSaveAISettings}
        onClose={() => setShowAIModal(false)}
      />

      {/* Educational Disclaimer Footer */}
      <footer className="mt-10 border-t border-slate-800/80 bg-slate-950 py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 text-xs text-slate-400 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              <strong>Lưu ý giáo dục:</strong> StockSense Academy cung cấp công cụ học phân tích kỹ
              thuật, từ điển chứng khoán, quản trị vốn và mô phỏng AI tự học — <em>không phải</em>{' '}
              khuyến nghị mua/bán hay tư vấn đầu tư tài chính.
            </span>
          </div>
          <span className="shrink-0 text-[11px] text-slate-500">
            React TypeScript + Python FastAPI • Deploy on Vercel
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
