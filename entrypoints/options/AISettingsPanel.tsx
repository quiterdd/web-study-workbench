import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  PlugZap,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { browser } from 'wxt/browser';
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_AI_PROMPTS,
  noteStorage,
  t,
} from '@/core';
import type {
  AIConfig,
  AITestResponseData,
  BackgroundRequest,
  BackgroundResponse,
  Locale,
} from '@/types';

export interface AISettingsPanelProps {
  locale: Locale;
  onConfigSaved?: (config: AIConfig) => void;
}

export function AISettingsPanel({
  locale,
  onConfigSaved,
}: AISettingsPanelProps) {
  const [config, setConfig] = useState<AIConfig>({
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    prompts: { ...DEFAULT_AI_PROMPTS },
  });
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  useEffect(() => {
    void noteStorage.getSettings().then((settings) => {
      setConfig(settings.ai);
    });
  }, []);

  const applyPreset = (preset: (typeof AI_PROVIDER_PRESETS)[number]) => {
    setConfig((prev) => ({
      ...prev,
      baseUrl: preset.baseUrl,
      model: preset.model,
    }));
    setFeedback({
      kind: 'info',
      text: `已填入 ${preset.label} 兼容地址与默认模型（${preset.model}），请补充你的 API Key。`,
    });
  };

  const handleResetPrompts = () => {
    setConfig((prev) => ({
      ...prev,
      prompts: { ...DEFAULT_AI_PROMPTS },
    }));
    setFeedback({ kind: 'info', text: '已恢复三套内置默认学习提示词，点击「保存配置」生效。' });
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const normalized: AIConfig = {
        ...config,
        baseUrl: config.baseUrl.trim(),
        apiKey: config.apiKey.trim(),
        model: config.model.trim(),
        prompts: {
          quickExplain:
            config.prompts.quickExplain.trim() || DEFAULT_AI_PROMPTS.quickExplain,
          batchClear:
            config.prompts.batchClear.trim() || DEFAULT_AI_PROMPTS.batchClear,
          makeAnkiCard:
            config.prompts.makeAnkiCard.trim() || DEFAULT_AI_PROMPTS.makeAnkiCard,
        },
      };
      await noteStorage.saveSettings({ ai: normalized });
      setConfig(normalized);
      onConfigSaved?.(normalized);
      setFeedback({
        kind: 'success',
        text: normalized.enabled
          ? 'AI 助教配置已保存，网页端「拦路虎」「本页清障」「一键制卡」已解锁。'
          : 'AI 助教已关闭，网页端将保持零 AI 按钮的纯净笔记界面。',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const resp = (await browser.runtime.sendMessage({
        type: 'AI_TEST_CONNECTION',
        config: {
          ...config,
          baseUrl: config.baseUrl.trim(),
          apiKey: config.apiKey.trim(),
          model: config.model.trim(),
        },
      } satisfies BackgroundRequest)) as BackgroundResponse<AITestResponseData>;

      if (resp?.ok && resp.data.ok) {
        setFeedback({ kind: 'success', text: resp.data.message });
      } else {
        const msg = resp?.ok ? resp.data.message : resp?.error || '连接测试失败';
        setFeedback({ kind: 'error', text: msg });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '连接测试失败',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Status Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:bg-violet-500/20 dark:text-violet-400">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">{t(locale, 'ai.title')}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    config.enabled
                      ? 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {config.enabled
                    ? t(locale, 'ai.badgeEnabled')
                    : t(locale, 'ai.badgeDisabled')}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t(locale, 'ai.desc')}
              </p>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              className="h-4 w-4 rounded border-slate-300 accent-violet-600"
            />
            {t(locale, 'ai.enable')}
          </label>
        </div>

        <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <span>{t(locale, 'ai.privacyNote')}</span>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start gap-2 rounded-xl border px-3.5 py-3 text-xs ${
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-200'
              : feedback.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-violet-200 bg-violet-50 text-violet-900 dark:border-violet-500/30 dark:bg-violet-950/40 dark:text-violet-200'
          }`}
        >
          {feedback.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Provider Config Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold">{t(locale, 'ai.providerSection')}</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {AI_PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Base URL
            </label>
            <input
              type="url"
              value={config.baseUrl}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, baseUrl: e.target.value }))
              }
              placeholder="DeepSeek: https://api.deepseek.com/v1 | OpenAI: https://api.openai.com/v1 | Gemini: https://generativelanguage.googleapis.com/v1beta/openai"
              className="mt-1.5 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              API Key
            </label>
            <div className="relative mt-1.5">
              <input
                type={showKey ? 'text' : 'password'}
                value={config.apiKey}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                }
                placeholder="sk-... / AIza..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showKey ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Model Name
            </label>
            <input
              type="text"
              value={config.model}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, model: e.target.value }))
              }
              placeholder="deepseek-chat / gpt-4o-mini / gemini-2.5-flash"
              className="mt-1.5 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? t(locale, 'common.saving') : t(locale, 'sync.saveConfig')}
          </button>

          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testing || !config.baseUrl.trim() || !config.apiKey.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t(locale, 'sync.testConnection')}
          </button>
        </div>
      </section>

      {/* Prompt Templates */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold">{t(locale, 'ai.promptsSection')}</h3>
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {t(locale, 'ai.promptsVars')}{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{{quote}}'}</code>{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{{context}}'}</code>{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{{comment}}'}</code>{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{{pageTitle}}'}</code>{' '}
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">{'{{questionsList}}'}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetPrompts}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t(locale, 'ai.resetPrompts')}
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'ai.prompt1Label')}
            </label>
            <textarea
              rows={3}
              value={config.prompts.quickExplain}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  prompts: { ...prev.prompts, quickExplain: e.target.value },
                }))
              }
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'ai.prompt2Label')}
            </label>
            <textarea
              rows={3}
              value={config.prompts.batchClear}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  prompts: { ...prev.prompts, batchClear: e.target.value },
                }))
              }
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'ai.prompt3Label')}
            </label>
            <textarea
              rows={4}
              value={config.prompts.makeAnkiCard}
              onChange={(e) =>
                setConfig((prev) => ({
                  ...prev,
                  prompts: { ...prev.prompts, makeAnkiCard: e.target.value },
                }))
              }
              className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
