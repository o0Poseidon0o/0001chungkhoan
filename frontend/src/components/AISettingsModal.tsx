import { useState } from 'react';
import { CheckCircle2, ExternalLink, KeyRound, Loader2, X, XCircle } from 'lucide-react';
import { testAIConnectionApi } from '../api';
import type { AIProviderId, LocalAISettings } from '../types';

interface Props {
  open: boolean;
  settings: LocalAISettings;
  onSave: (next: LocalAISettings) => void;
  onClose: () => void;
}

const PROVIDER_META: Record<
  AIProviderId,
  { label: string; model: string; baseUrl: string; helpUrl: string; helpText: string }
> = {
  gemini: {
    label: 'Google Gemini (Miễn phí gói Free Tier)',
    model: 'gemini-2.5-flash',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    helpUrl: 'https://aistudio.google.com/apikey',
    helpText: 'Lấy API Key Google Gemini miễn phí tại Google AI Studio',
  },
  claude: {
    label: 'Anthropic Claude (Sonnet 4 / 3.7)',
    model: 'claude-sonnet-4-20250514',
    baseUrl: 'https://api.anthropic.com/v1',
    helpUrl: 'https://console.anthropic.com/settings/keys',
    helpText: 'Lấy API Key Claude tại Anthropic Console',
  },
  openai: {
    label: 'OpenAI (ChatGPT — GPT-4o-mini / GPT-4o)',
    model: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    helpUrl: 'https://platform.openai.com/api-keys',
    helpText: 'Lấy API Key OpenAI tại OpenAI Platform',
  },
  groq: {
    label: 'Groq (Llama 3.3 70B — Siêu nhanh, có gói miễn phí)',
    model: 'llama-3.3-70b-versatile',
    baseUrl: 'https://api.groq.com/openai/v1',
    helpUrl: 'https://console.groq.com/keys',
    helpText: 'Lấy API Key Groq miễn phí tại Groq Console',
  },
  deepseek: {
    label: 'DeepSeek (DeepSeek-Chat / Reasoner)',
    model: 'deepseek-chat',
    baseUrl: 'https://api.deepseek.com/v1',
    helpUrl: 'https://platform.deepseek.com/api_keys',
    helpText: 'Lấy API Key DeepSeek tại DeepSeek Platform',
  },
  custom: {
    label: 'OpenRouter / OpenAI-Compatible tùy chỉnh',
    model: 'anthropic/claude-3.5-sonnet',
    baseUrl: 'https://openrouter.ai/api/v1',
    helpUrl: 'https://openrouter.ai/keys',
    helpText: 'Dùng OpenRouter để gọi Gemini, Claude, GPT qua 1 key duy nhất',
  },
};

export function AISettingsModal({ open, settings, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<LocalAISettings>(settings);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (!open) return null;

  const meta = PROVIDER_META[draft.provider] ?? PROVIDER_META.gemini;

  const handleProviderChange = (p: AIProviderId) => {
    const m = PROVIDER_META[p];
    setDraft({
      ...draft,
      provider: p,
      model: m.model,
      baseUrl: m.baseUrl,
    });
    setTestResult(null);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAIConnectionApi(draft);
      setTestResult({ ok: res.ok, message: res.message });
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Lỗi kết nối thử nghiệm.',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <KeyRound className="h-5 w-5 text-emerald-400" />
              Kết nối Trợ lý AI (Gemini, Claude, ChatGPT, Groq, DeepSeek)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              API Key lưu <strong>100% cục bộ trong trình duyệt (localStorage)</strong> của bạn, không
              lưu lên máy chủ. Để trống Key nếu muốn dùng AI Định lượng Nội bộ miễn phí.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <label className="block text-xs text-slate-300">
            Nhà cung cấp AI
            <select
              value={draft.provider}
              onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              {(Object.keys(PROVIDER_META) as AIProviderId[]).map((id) => (
                <option key={id} value={id}>
                  {PROVIDER_META[id].label}
                </option>
              ))}
            </select>
          </label>

          <a
            href={meta.helpUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline"
          >
            <ExternalLink className="h-3 w-3" />
            {meta.helpText}
          </a>

          <label className="block text-xs text-slate-300">
            API Key cá nhân
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => {
                setDraft({ ...draft, apiKey: e.target.value });
                setTestResult(null);
              }}
              placeholder="Dán API Key (AIza..., sk-ant-..., sk-..., gsk_...)"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block text-xs text-slate-300">
              Tên Model
              <input
                value={draft.model}
                onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>

            <label className="block text-xs text-slate-300">
              Base URL
              <input
                value={draft.baseUrl}
                onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </label>
          </div>
        </div>

        {testResult && (
          <div
            className={`mt-4 flex items-start gap-2 rounded-xl border p-3 text-xs ${
              testResult.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{testResult.message}</span>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTest}
              disabled={testing || !draft.apiKey.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
            >
              {testing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Kiểm tra kết nối
            </button>
            {draft.apiKey && (
              <button
                type="button"
                onClick={() => {
                  setDraft({ ...draft, apiKey: '' });
                  setTestResult(null);
                }}
                className="rounded-lg border border-rose-500/30 px-2.5 py-2 text-xs text-rose-300 hover:bg-rose-500/10"
              >
                Xóa Key
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Lưu cấu hình
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
