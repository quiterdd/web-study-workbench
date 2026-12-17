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
} from '@/core';
import type {
  BackgroundRequest,
  BackgroundResponse,
  SyncNowResponseData,
  SyncRollbackResponseData,
  SyncSnapshotMeta,
  SyncState,
  SyncStatusResponseData,
  SyncTestResponseData,
  WebDAVConfig,
} from '@/types';

export interface SyncSettingsPanelProps {
  onNotesMutated: () => Promise<void>;
}

function formatTimestamp(ts: number | null | undefined): string {
  if (!ts) return '尚未同步';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function SyncSettingsPanel({ onNotesMutated }: SyncSettingsPanelProps) {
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
        label: '纯本地模式',
        className:
          'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
      };
    }
    switch (syncState?.status) {
      case 'syncing':
        return {
          label: '同步中',
          className:
            'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
        };
      case 'synced':
        return {
          label: '已同步',
          className:
            'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
        };
      case 'rate_limited':
        return {
          label: '限流退避中',
          className:
            'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
        };
      case 'error':
        return {
          label: '同步异常',
          className:
            'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
        };
      default:
        return {
          label: '待同步',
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
                <h2 className="text-base font-semibold">WebDAV 双向云同步</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${statusBadge.className}`}
                >
                  {statusBadge.label}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                完全可选：不填配置即为纯本地游客模式；所有网络请求仅在 Background 代理发送，凭证绝不上传。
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
            启用 WebDAV
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <span>上次同步：{formatTimestamp(syncState?.lastSyncAt)}</span>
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
          <h3 className="text-sm font-semibold">服务器配置</h3>
          <button
            type="button"
            onClick={handleFillJianguoyun}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            一键填入坚果云默认地址
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              WebDAV 服务器地址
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
              账号 / 邮箱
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
              应用密码（坚果云请在安全选项中生成）
            </label>
            <div className="relative mt-1.5">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={config.password}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, password: e.target.value }))
                }
                placeholder="第三方应用专用密码"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pr-9 pl-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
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
              远程专属目录（首次同步将通过 MKCOL 自动创建，保存为 notes.json）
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
                  开启「变更后 15 秒防抖自动同步」（可选）
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  笔记新增、修改或删除后合并等待 15 秒再自动推送；若遇坚果云 429 限流将自动退避，不影响本地使用。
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
            {saving ? '保存中…' : '保存配置'}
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
            测试连接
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
            {syncing ? '正在同步…' : '立即双向同步'}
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
            <h3 className="text-sm font-semibold">防丢保护：同步前本地快照</h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              每次云端合并覆盖本地数据前，系统都会自动保留最近 1 份完整本地快照，异常时可一键无损回滚。
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 px-3.5 py-2.5 dark:bg-slate-800/60">
              {snapshot ? (
                <div className="text-xs">
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    最近快照时间：{formatTimestamp(snapshot.createdAt)}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    包含 {snapshot.noteCount} 条有效笔记
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  暂无同步前快照（首次从云端拉取更新覆盖本地时会自动生成）。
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
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRollback()}
                        disabled={rollingBack}
                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        {rollingBack ? '回滚中…' : '确认回滚本地数据'}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRollback(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      一键回滚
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
