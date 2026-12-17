import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  History,
  Loader2,
  PlugZap,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { browser } from 'wxt/browser';
import {
  DEFAULT_WEBDAV_REMOTE_DIR,
  JIANGUOYUN_WEBDAV_ENDPOINT,
  noteStorage,
  t,
} from '@/core';
import type {
  BackgroundRequest,
  BackgroundResponse,
  Locale,
  SyncNowResponseData,
  SyncRollbackResponseData,
  SyncSnapshotMeta,
  SyncState,
  SyncStatusResponseData,
  SyncTestResponseData,
  WebDAVConfig,
} from '@/types';

export interface SyncSettingsPanelProps {
  locale: Locale;
  onNotesMutated: () => Promise<void>;
}

function formatTimestamp(ts: number | null | undefined, locale: Locale): string {
  if (!ts) return t(locale, 'sync.neverSynced');
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function SyncSettingsPanel({
  locale,
  onNotesMutated,
}: SyncSettingsPanelProps) {
  const [config, setConfig] = useState<WebDAVConfig>({
    enabled: false,
    endpoint: '',
    username: '',
    password: '',
    remotePath: DEFAULT_WEBDAV_REMOTE_DIR,
    autoSync: false,
  });
  const [showPassword, setShowPassword] = useState(false);
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [snapshot, setSnapshot] = useState<SyncSnapshotMeta | null>(null);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [confirmRollback, setConfirmRollback] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const refreshStatus = useCallback(async () => {
    const settings = await noteStorage.getSettings();
    setConfig(settings.webdav);

    try {
      const resp = (await browser.runtime.sendMessage({
        type: 'SYNC_GET_STATUS',
      } satisfies BackgroundRequest)) as BackgroundResponse<SyncStatusResponseData>;

      if (resp?.ok) {
        setSyncState(resp.data.state);
        setSnapshot(resp.data.snapshot);
      }
    } catch {
      // Background might be waking up; safe to ignore initial status error
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const handleFillJianguoyun = () => {
    setConfig((prev) => ({
      ...prev,
      enabled: true,
      endpoint: JIANGUOYUN_WEBDAV_ENDPOINT,
      remotePath: prev.remotePath.trim() || DEFAULT_WEBDAV_REMOTE_DIR,
    }));
    setFeedback({
      kind: 'info',
      text: '已填入坚果云默认 WebDAV 地址，请继续填写你的坚果云邮箱与第三方「应用密码」。',
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const normalized: WebDAVConfig = {
        ...config,
        endpoint: config.endpoint.trim(),
        username: config.username.trim(),
        remotePath: config.remotePath.trim() || DEFAULT_WEBDAV_REMOTE_DIR,
      };
      await noteStorage.saveSettings({ webdav: normalized });
      setConfig(normalized);
      setFeedback({
        kind: 'success',
        text: normalized.enabled
          ? 'WebDAV 配置已保存至本地浏览器存储。'
          : '已切换回纯本地游客模式，不会发起任何云端请求。',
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
        type: 'SYNC_TEST_CONNECTION',
        config: {
          ...config,
          endpoint: config.endpoint.trim(),
          username: config.username.trim(),
          remotePath: config.remotePath.trim() || DEFAULT_WEBDAV_REMOTE_DIR,
        },
      } satisfies BackgroundRequest)) as BackgroundResponse<SyncTestResponseData>;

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

  const handleSyncNow = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      // Save latest form changes before running sync
      const normalized: WebDAVConfig = {
        ...config,
        enabled: true,
        endpoint: config.endpoint.trim(),
        username: config.username.trim(),
        remotePath: config.remotePath.trim() || DEFAULT_WEBDAV_REMOTE_DIR,
      };
      await noteStorage.saveSettings({ webdav: normalized });
      setConfig(normalized);

      const resp = (await browser.runtime.sendMessage({
        type: 'SYNC_NOW',
        force: true,
      } satisfies BackgroundRequest)) as BackgroundResponse<SyncNowResponseData>;

      if (resp?.ok) {
        setSyncState(resp.data.state);
        setSnapshot(resp.data.snapshot);
        setFeedback({ kind: 'success', text: resp.data.message });
        await onNotesMutated();
      } else {
        await refreshStatus();
        setFeedback({
          kind: resp?.code === 'RATE_LIMITED' ? 'info' : 'error',
          text: resp?.error || '同步失败',
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '同步失败',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRollback = async () => {
    setRollingBack(true);
    setConfirmRollback(false);
    setFeedback(null);
    try {
      const resp = (await browser.runtime.sendMessage({
        type: 'SYNC_ROLLBACK_SNAPSHOT',
      } satisfies BackgroundRequest)) as BackgroundResponse<SyncRollbackResponseData>;

      if (resp?.ok) {
        setFeedback({ kind: 'success', text: resp.data.message });
        await Promise.all([refreshStatus(), onNotesMutated()]);
      } else {
        setFeedback({ kind: 'error', text: resp?.error || '快照回滚失败' });
      }
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : '快照回滚失败',
      });
    } finally {
      setRollingBack(false);
    }
  };

  const statusBadge = (() => {
    if (!config.enabled) {
      return {
        label: t(locale, 'sync.badgeLocal'),
        className:
          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      };
    }
    switch (syncState?.status) {
      case 'syncing':
        return {
          label: t(locale, 'sync.badgeSyncing'),
          className:
            'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
        };
      case 'synced':
        return {
          label: t(locale, 'sync.badgeSynced'),
          className:
            'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
        };
      case 'rate_limited':
        return {
          label: t(locale, 'sync.badgeRateLimited'),
          className:
            'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
        };
      case 'error':
        return {
          label: t(locale, 'sync.badgeError'),
          className:
            'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
        };
      default:
        return {
          label: t(locale, 'sync.badgeIdle'),
          className:
            'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
        };
    }
  })();

  return (
    <div className="space-y-5">
      {/* Header Status Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
              {config.enabled ? (
                <Cloud className="h-5 w-5" aria-hidden="true" />
              ) : (
                <CloudOff className="h-5 w-5 text-slate-400" aria-hidden="true" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold">{t(locale, 'sync.title')}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t(locale, 'sync.desc')}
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
              className="h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
            />
            {t(locale, 'sync.enable')}
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <span>
            {t(locale, 'sync.lastSync', {
              time: formatTimestamp(syncState?.lastSyncAt, locale),
            })}
          </span>
          {syncState?.lastMessage && (
            <span className="truncate text-slate-500 dark:text-slate-400">
              {syncState.lastMessage}
            </span>
          )}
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
                : 'border-blue-200 bg-blue-50 text-blue-900 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-200'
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

      {/* Configuration Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <h3 className="text-sm font-semibold">{t(locale, 'sync.serverConfig')}</h3>
          <button
            type="button"
            onClick={handleFillJianguoyun}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t(locale, 'sync.fillJianguoyun')}
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'sync.endpointLabel')}
            </label>
            <input
              type="url"
              value={config.endpoint}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, endpoint: e.target.value }))
              }
              placeholder="https://dav.jianguoyun.com/dav/"
              className="mt-1.5 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'sync.usernameLabel')}
            </label>
            <input
              type="text"
              autoComplete="username"
              value={config.username}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, username: e.target.value }))
              }
              placeholder="your-email@example.com"
              className="mt-1.5 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'sync.passwordLabel')}
            </label>
            <div className="relative mt-1.5">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={config.password}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, password: e.target.value }))
                }
                placeholder={t(locale, 'sync.passwordPlaceholder')}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label="Toggle password visibility"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t(locale, 'sync.remotePathLabel')}
            </label>
            <input
              type="text"
              value={config.remotePath}
              onChange={(e) =>
                setConfig((prev) => ({ ...prev, remotePath: e.target.value }))
              }
              placeholder="/StudyHighlighter/"
              className="mt-1.5 h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <input
                type="checkbox"
                checked={config.autoSync}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, autoSync: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-slate-900 dark:accent-slate-100"
              />
              <div>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {t(locale, 'sync.autoSyncTitle')}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {t(locale, 'sync.autoSyncDesc')}
                </p>
              </div>
            </label>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saving ? t(locale, 'common.saving') : t(locale, 'sync.saveConfig')}
          </button>

          <button
            type="button"
            onClick={() => void handleTestConnection()}
            disabled={testing || !config.endpoint.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            {testing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {t(locale, 'sync.testConnection')}
          </button>

          <button
            type="button"
            onClick={() => void handleSyncNow()}
            disabled={syncing || !config.endpoint.trim() || !config.username.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {syncing ? t(locale, 'sync.syncingBtn') : t(locale, 'sync.syncNowBtn')}
          </button>
        </div>
      </section>

      {/* Safety Snapshot & One-Click Rollback */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold">{t(locale, 'sync.snapshotTitle')}</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t(locale, 'sync.snapshotDesc')}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800/60">
              {snapshot ? (
                <div className="text-xs">
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {t(locale, 'sync.snapshotTime', {
                      time: formatTimestamp(snapshot.createdAt, locale),
                    })}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {t(locale, 'sync.snapshotCount', { count: snapshot.noteCount })}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(locale, 'sync.noSnapshot')}
                </p>
              )}

              {snapshot && (
                <div className="flex items-center gap-2">
                  {confirmRollback ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmRollback(false)}
                        className="rounded-lg px-2.5 py-1.5 text-xs text-slate-500 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        {t(locale, 'common.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRollback()}
                        disabled={rollingBack}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        {rollingBack
                          ? t(locale, 'sync.rollingBackBtn')
                          : t(locale, 'sync.confirmRollbackBtn')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRollback(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      {t(locale, 'sync.rollbackBtn')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
