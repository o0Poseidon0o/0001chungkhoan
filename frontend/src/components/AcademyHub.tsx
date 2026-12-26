import { useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Calculator,
  CandlestickChart as CandleIcon,
  CheckCircle2,
  ChevronRight,
  GraduationCap,
  LineChart,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { ACADEMY_LESSONS, type Lesson } from '../data/lessons';
import {
  GLOSSARY_CATEGORIES,
  STOCK_GLOSSARY,
  type GlossaryCategory,
} from '../data/glossary';
import { CandlestickVisualGuide } from './CandlestickVisualGuide';

interface Props {
  completedIds: string[];
  onCompleteLesson: (id: string) => void;
  onPracticeSymbol: (symbol: string) => void;
}

type AcademySubTab = 'lessons' | 'anatomy' | 'glossary';

export function AcademyHub({ completedIds, onCompleteLesson, onPracticeSymbol }: Props) {
  const [subTab, setSubTab] = useState<AcademySubTab>('lessons');
  const [selectedLesson, setSelectedLesson] = useState<Lesson>(ACADEMY_LESSONS[0]);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // Glossary state
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [glossaryCat, setGlossaryCat] = useState<'all' | GlossaryCategory>('all');

  // Interactive Risk & Position Size Calculator
  const [calcCapital, setCalcCapital] = useState<number>(100000000);
  const [calcRiskPct, setCalcRiskPct] = useState<number>(2);
  const [calcEntry, setCalcEntry] = useState<number>(47000);
  const [calcSl, setCalcSl] = useState<number>(44000);

  const progressPct = Math.round((completedIds.length / ACADEMY_LESSONS.length) * 100);

  const handleSelectLesson = (lesson: Lesson) => {
    setSelectedLesson(lesson);
    setSelectedOption(null);
    setQuizSubmitted(false);
  };

  const handleSubmitQuiz = () => {
    if (selectedOption === null) return;
    setQuizSubmitted(true);
    if (selectedOption === selectedLesson.quiz.correctIndex) {
      onCompleteLesson(selectedLesson.id);
    }
  };

  const maxRiskAmount = (calcCapital * calcRiskPct) / 100;
  const riskPerShare = Math.abs(calcEntry - calcSl);
  const safeShares = riskPerShare > 0 ? Math.floor(maxRiskAmount / riskPerShare) : 0;
  const positionValue = safeShares * calcEntry;
  const capitalAllocationPct = calcCapital > 0 ? (positionValue / calcCapital) * 100 : 0;
  const suggestedTp =
    calcEntry > calcSl ? calcEntry + riskPerShare * 2 : calcEntry - riskPerShare * 2;

  const filteredGlossary = STOCK_GLOSSARY.filter((item) => {
    if (glossaryCat !== 'all' && item.category !== glossaryCat) return false;
    if (!glossaryQuery.trim()) return true;
    const q = glossaryQuery.trim().toLowerCase();
    return (
      item.term.toLowerCase().includes(q) ||
      item.fullName.toLowerCase().includes(q) ||
      item.shortExplain.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-emerald-950/60 via-slate-900 to-slate-900 p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <GraduationCap className="h-3.5 w-3.5" />
              Lộ trình đầu tư hợp lý cho người mới
            </div>
            <h2 className="mt-2 text-2xl font-bold text-white">
              Học Viện Chứng Khoán Thực Chiến
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-300">
              Đầy đủ 3 phần: Lộ trình 6 bài học + Trắc nghiệm, Hình ảnh giải phẫu Nến Nhật &amp; Mô
              hình trực quan, và Từ điển 34+ từ viết tắt &amp; thuật ngữ chứng khoán chuyên môn.
            </p>
          </div>
          <div className="min-w-[210px] rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Tiến độ bài học</span>
              <span className="font-semibold text-emerald-400">
                {completedIds.length}/{ACADEMY_LESSONS.length} bài ({progressPct}%)
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-400">
              Lưu tự động trên trình duyệt — không cần đăng nhập.
            </p>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-800/80 pt-4">
          <button
            onClick={() => setSubTab('lessons')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'lessons'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Lộ trình 6 Bài Học &amp; Quản trị vốn
          </button>
          <button
            onClick={() => setSubTab('anatomy')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'anatomy'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <CandleIcon className="h-4 w-4" />
            Hình Ảnh Biểu Đồ Nến &amp; Mô Hình Trực Quan
          </button>
          <button
            onClick={() => setSubTab('glossary')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === 'glossary'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <BookMarked className="h-4 w-4" />
            Từ Điển Từ Viết Tắt &amp; Thuật Ngữ ({STOCK_GLOSSARY.length})
          </button>
        </div>
      </div>

      {/* Sub-tab 2: Visual Candlestick Anatomy */}
      {subTab === 'anatomy' && <CandlestickVisualGuide />}

      {/* Sub-tab 3: Stock Abbreviations & Glossary Dictionary */}
      {subTab === 'glossary' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={glossaryQuery}
                  onChange={(e) => setGlossaryQuery(e.target.value)}
                  placeholder="Tra nhanh thuật ngữ (vd: HOSE, ATO, T+2.5, P/E, ROE, EMA, RSI, SL, FOMO...)"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {GLOSSARY_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setGlossaryCat(c.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      glossaryCat === c.id
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <p className="mt-3 text-xs text-slate-400">
              Hiển thị <strong>{filteredGlossary.length}</strong> thuật ngữ / từ viết tắt chứng khoán
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredGlossary.map((item) => (
              <div
                key={item.term}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 hover:border-slate-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-sm font-bold text-emerald-300">
                    {item.term}
                  </span>
                  <span className="text-[11px] text-slate-400">{item.fullName}</span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-slate-200">{item.shortExplain}</p>
                <div className="mt-2.5 rounded-lg bg-slate-950/70 px-3 py-2 text-[11px] text-sky-200">
                  <strong className="text-sky-400">Ví dụ: </strong>
                  {item.example}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-tab 1: 6-Lesson Curriculum + Position Size Calculator */}
      {subTab === 'lessons' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            {ACADEMY_LESSONS.map((lesson) => {
              const done = completedIds.includes(lesson.id);
              const active = selectedLesson.id === lesson.id;
              return (
                <button
                  key={lesson.id}
                  onClick={() => handleSelectLesson(lesson)}
                  className={`w-full rounded-xl border p-3.5 text-left transition ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-900/70 hover:border-slate-700 hover:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          done
                            ? 'bg-emerald-500 text-slate-950'
                            : active
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {done ? <CheckCircle2 className="h-4 w-4" /> : lesson.order}
                      </span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {lesson.level}
                      </span>
                      <span className="text-[11px] text-slate-400">{lesson.duration}</span>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                  </div>
                  <h3 className="mt-2 text-sm font-semibold text-slate-100">{lesson.title}</h3>
                </button>
              );
            })}
          </div>

          <div className="space-y-5 lg:col-span-8">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
                  <BookOpen className="h-3.5 w-3.5" />
                  Bài {selectedLesson.order} • {selectedLesson.level} • {selectedLesson.duration}
                </span>
                <button
                  onClick={() => onPracticeSymbol(selectedLesson.practiceSymbol)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400"
                >
                  <LineChart className="h-3.5 w-3.5" />
                  Thực hành ngay trên biểu đồ {selectedLesson.practiceSymbol}
                </button>
              </div>

              <h3 className="mt-3 text-xl font-bold text-white">{selectedLesson.title}</h3>
              <p className="mt-1 text-sm text-slate-400">{selectedLesson.subtitle}</p>
              <p className="mt-4 leading-relaxed text-slate-200">{selectedLesson.summary}</p>

              <div className="mt-5 space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Điểm cốt lõi cần nhớ
                </h4>
                {selectedLesson.keyPoints.map((pt, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 p-3 text-sm text-slate-200"
                  >
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{pt}</span>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
                <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
                <div>
                  <span className="font-semibold text-amber-300">Nguyên tắc vàng: </span>
                  {selectedLesson.goldenRule}
                </div>
              </div>

              {/* Quiz */}
              <div className="mt-6 rounded-xl border border-slate-700/80 bg-slate-950/80 p-5">
                <h4 className="text-sm font-semibold text-white">
                  🧩 Kiểm tra nhanh kiến thức (Hoàn thành bài học)
                </h4>
                <p className="mt-2 text-sm text-slate-300">{selectedLesson.quiz.question}</p>
                <div className="mt-3 space-y-2">
                  {selectedLesson.quiz.options.map((opt, idx) => {
                    const isSelected = selectedOption === idx;
                    const isCorrect = idx === selectedLesson.quiz.correctIndex;
                    let style = 'border-slate-800 bg-slate-900 hover:border-slate-700 text-slate-200';
                    if (quizSubmitted) {
                      if (isCorrect) style = 'border-emerald-500 bg-emerald-500/15 text-emerald-200';
                      else if (isSelected && !isCorrect) style = 'border-rose-500 bg-rose-500/15 text-rose-200';
                    } else if (isSelected) {
                      style = 'border-sky-500 bg-sky-500/15 text-sky-100';
                    }
                    return (
                      <button
                        key={idx}
                        onClick={() => {
                          if (!quizSubmitted) setSelectedOption(idx);
                        }}
                        className={`w-full rounded-lg border px-3.5 py-2.5 text-left text-sm transition ${style}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {!quizSubmitted ? (
                    <button
                      disabled={selectedOption === null}
                      onClick={handleSubmitQuiz}
                      className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Kiểm tra đáp án
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setSelectedOption(null);
                        setQuizSubmitted(false);
                      }}
                      className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Làm lại câu hỏi
                    </button>
                  )}
                </div>

                {quizSubmitted && (
                  <div
                    className={`mt-4 rounded-lg border p-3.5 text-sm ${
                      selectedOption === selectedLesson.quiz.correctIndex
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                    }`}
                  >
                    <p className="font-semibold">
                      {selectedOption === selectedLesson.quiz.correctIndex
                        ? '✅ Chính xác! Bạn đã hoàn thành bài học này.'
                        : '❌ Chưa chính xác lắm — xem giải thích bên dưới và thử lại nhé:'}
                    </p>
                    <p className="mt-1 text-slate-200">{selectedLesson.quiz.explanation}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Position Size Calculator */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6">
              <div className="flex items-center gap-2">
                <Calculator className="h-5 w-5 text-emerald-400" />
                <h3 className="text-base font-bold text-white">
                  Công cụ tính khối lượng mua an toàn (Quy tắc 1–2% rủi ro)
                </h3>
              </div>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block text-xs text-slate-400">
                  Tổng vốn đầu tư
                  <input
                    type="number"
                    value={calcCapital}
                    onChange={(e) => setCalcCapital(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Rủi ro tối đa / lệnh (%)
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="10"
                    value={calcRiskPct}
                    onChange={(e) => setCalcRiskPct(Number(e.target.value) || 1)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Giá mua dự kiến (Entry)
                  <input
                    type="number"
                    value={calcEntry}
                    onChange={(e) => setCalcEntry(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="block text-xs text-slate-400">
                  Giá cắt lỗ (Stop Loss)
                  <input
                    type="number"
                    value={calcSl}
                    onChange={(e) => setCalcSl(Number(e.target.value) || 0)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[11px] text-slate-400">Rủi ro tối đa</div>
                  <div className="mt-1 text-base font-bold text-rose-400">
                    {maxRiskAmount.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <div className="text-[11px] text-emerald-300">Khối lượng mua hợp lý</div>
                  <div className="mt-1 text-base font-bold text-emerald-400">
                    {safeShares.toLocaleString('en-US')} cp
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[11px] text-slate-400">Tỷ trọng giải ngân</div>
                  <div className="mt-1 text-base font-bold text-sky-400">
                    {capitalAllocationPct.toFixed(1)}% vốn
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
                  <div className="text-[11px] text-slate-400">Gợi ý Chốt lời (1:2)</div>
                  <div className="mt-1 text-base font-bold text-amber-400">
                    {suggestedTp.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
