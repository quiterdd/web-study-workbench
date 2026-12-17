import { useEffect, useState } from 'react';
import {
  BookOpen,
  Cloud,
  CloudOff,
  ExternalLink,
  Eye,
  EyeOff,
  Moon,
  PanelRightOpen,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { browser } from 'wxt/browser';
import {
  DEFAULT_LOCALE,
  getStatusLabel,
  isSupportedPageUrl,
  normalizeUrl,
  noteStorage,
  t,
  toggleLocaleValue,
} from '@/core';
import type {
  BackgroundRequest,
  BackgroundResponse,
  ContentScriptRequest,
  Locale,
  NoteStatus,
  PageStateData,
  SyncNowResponseData,
  SyncState,
  SyncStatusResponseData,
  ThemePreference,
} from '@/types';
import { STATUS_META_LIST } from '../content/statusMeta';

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

const EMPTY_COUNTS: Record<NoteStatus, number> = {
  highlight: 0,
  question: 0,
  deep_dive: 0,
  resolved: 0,
};

export default function App() {
  const [tabId, setTabId] = useState<number | null>(null);
  const [pageUrl, setPageUrl] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [supported, setSupported] = useState(true);
  const [totalActive, setTotalActive] = useState(0);
  const [counts, setCounts] = useState<Record<NoteStatus, number>>(EMPTY_COUNTS);
  const [highlightsVisible, setHighlightsVisible] = useState(true);
  const [contentReachable, setContentReachable] = useState(false);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [webdavEnabled, setWebdavEnabled] = useState(false);
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncHint, setSyncHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const resolvedTheme = resolveTheme(themePref);

  useEffect(() => {
    let active = true;

    async function init() {
      const settings = await noteStorage.getSettings();
      if (!active) return;
      setLocale(settings.locale);
      setThemePref(settings.theme);
      setWebdavEnabled(settings.webdav.enabled);

      // Query current WebDAV sync status from background
      try {
        const statusResp = (await browser.runtime.sendMessage({
          type: 'SYNC_GET_STATUS',
        } satisfies BackgroundRequest)) as BackgroundResponse<SyncStatusResponseData>;
        if (active && statusResp?.ok) {
          setSyncState(statusResp.data.state);
        }
      } catch {
        // Ignore if background is still waking
      }

      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const activeTab = tabs[0];
      const rawUrl = activeTab?.url ?? '';

      if (!active) return;

      if (!activeTab?.id || !isSupportedPageUrl(rawUrl)) {
        setSupported(false);
        setLoading(false);
        return;
      }

      setSupported(true);
      setTabId(activeTab.id);
      setPageUrl(normalizeUrl(rawUrl));
      setPageTitle(activeTab.title ?? rawUrl);

      // Always load authoritative counts directly from Local-First storage
      const pageNotes = await noteStorage.getNotesByUrl(rawUrl);
      if (!active) return;

      const nextCounts: Record<NoteStatus, number> = { ...EMPTY_COUNTS };
      for (const note of pageNotes) {
        nextCounts[note.status] += 1;
      }
      setTotalActive(pageNotes.length);
      setCounts(nextCounts);

      // Query live content script UI state if injected
      try {
        const resp = (await browser.tabs.sendMessage(activeTab.id, {
          type: 'GET_PAGE_STATE',
        } satisfies ContentScriptRequest)) as BackgroundResponse<PageStateData> | undefined;

        if (active && resp?.ok) {
          setHighlightsVisible(resp.data.highlightsVisible);
          setContentReachable(true);
        }
      } catch {
        if (active) setContentReachable(false);
      } finally {
        if (active) setLoading(false);
      }
    }

    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleHighlights = async () => {
    if (tabId === null) return;
    const nextVisible = !highlightsVisible;
    try {
      const resp = (await browser.tabs.sendMessage(tabId, {
        type: 'SET_HIGHLIGHTS_VISIBLE',
        visible: nextVisible,
      } satisfies ContentScriptRequest)) as BackgroundResponse<PageStateData> | undefined;

      if (resp?.ok) {
        setHighlightsVisible(resp.data.highlightsVisible);
        setContentReachable(true);
      }
    } catch {
      setContentReachable(false);
    }
  };

  const handleOpenDrawer = async () => {
    if (tabId === null) return;
    try {
      await browser.tabs.sendMessage(tabId, {
        type: 'TOGGLE_DRAWER',
        open: true,
      } satisfies ContentScriptRequest);
      window.close();
    } catch {
      setContentReachable(false);
    }
  };

  const handleOpenOptions = async (hash = '') => {
    if (hash) {
      const optionsUrl = browser.runtime.getURL('/options.html');
      await browser.tabs.create({ url: `${optionsUrl}${hash}` });
      return;
    }
    try {
      await browser.runtime.openOptionsPage();
    } catch {
      const optionsUrl = browser.runtime.getURL('/options.html');
      await browser.tabs.create({ url: optionsUrl });
    }
  };

  const handleQuickSync = async () => {
    setSyncing(true);
    setSyncHint(null);
    try {
      const resp = (await browser.runtime.sendMessage({
        type: 'SYNC_NOW',
        force: true,
      } satisfies BackgroundRequest)) as BackgroundResponse<SyncNowResponseData>;

      if (resp?.ok) {
        setSyncState(resp.data.state);
        setSyncHint(resp.data.message);
      } else {
        setSyncHint(resp?.error || '同步失败');
      }
    } catch {
      setSyncHint('同步请求失败，请检查 WebDAV 配置');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleTheme = () => {
    const next: ThemePreference = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemePref(next);
    void noteStorage.saveSettings({ theme: next });
  };

  const handleToggleLocale = () => {
    const next = toggleLocaleValue(locale);
    setLocale(next);
    void noteStorage.saveSettings({ locale: next });
  };

  return (
    <main
      data-wsw-theme={resolvedTheme}
      className="w-80 bg-white p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100"
    >
      {/* Header */}
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-tight">
              {t(locale, 'common.appName')}
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(locale, 'common.tagline')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleLocale}
            title={t(locale, 'common.switchLocale')}
            aria-label={t(locale, 'common.switchLocale')}
            className="inline-flex h-8 items-center justify-center rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {t(locale, 'common.localeShort')}
          </button>

          <button
            type="button"
            onClick={handleToggleTheme}
            title={
              resolvedTheme === 'dark'
                ? t(locale, 'common.themeLight')
                : t(locale, 'common.themeDark')
            }
            aria-label={t(locale, 'common.themeDark')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Current Page Stats */}
      <section className="mt-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/60">
        {loading ? (
          <p className="py-3 text-center text-xs text-slate-500 dark:text-slate-400">
            {t(locale, 'popup.loading')}
          </p>
        ) : !supported ? (
          <p className="py-2 text-xs text-slate-500 dark:text-slate-400">
            {t(locale, 'popup.unsupported')}
          </p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-800 dark:text-slate-100">
                  {pageTitle || t(locale, 'popup.currentPage')}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {pageUrl}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white dark:bg-slate-100 dark:text-slate-900">
                {t(locale, 'popup.noteCount', { count: totalActive })}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-1.5">
              {STATUS_META_LIST.map((meta) => (
                <div
                  key={meta.value}
                  className="flex flex-col items-center rounded-lg border border-slate-200/80 bg-white px-1.5 py-1.5 dark:border-slate-700/80 dark:bg-slate-900/70"
                >
                  <div className="flex items-center gap-1">
                    <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {getStatusLabel(locale, meta.value, true)}
                    </span>
                  </div>
                  <span className="mt-0.5 text-sm font-semibold">
                    {counts[meta.value]}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Compact WebDAV Sync Status Indicator */}
      <section className="mt-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {webdavEnabled ? (
              <Cloud className="h-3.5 w-3.5 shrink-0 text-blue-500" aria-hidden="true" />
            ) : (
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            )}
            <span className="truncate text-xs text-slate-700 dark:text-slate-200">
              {!webdavEnabled
                ? t(locale, 'popup.localMode')
                : syncState?.status === 'rate_limited'
                  ? t(locale, 'popup.syncRateLimited')
                  : syncState?.status === 'error'
                    ? t(locale, 'popup.syncError')
                    : syncState?.lastSyncAt
                      ? t(locale, 'popup.synced')
                      : t(locale, 'popup.syncReady')}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {webdavEnabled ? (
              <button
                type="button"
                onClick={() => void handleQuickSync()}
                disabled={syncing}
                title={t(locale, 'popup.syncNow')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RefreshCw
                  className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {syncing ? t(locale, 'popup.syncing') : t(locale, 'popup.syncNow')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleOpenOptions('#sync')}
                className="rounded-lg px-2 py-1 text-[11px] font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                {t(locale, 'popup.configureSync')}
              </button>
            )}
          </div>
        </div>
        {syncHint && (
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            {syncHint}
          </p>
        )}
      </section>

      {/* Actions */}
      <section className="mt-3 space-y-2">
        {supported && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleToggleHighlights()}
              disabled={!contentReachable}
              title={
                contentReachable ? undefined : t(locale, 'popup.refreshHint')
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {highlightsVisible ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(locale, 'popup.hideHighlights')}
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {t(locale, 'popup.showHighlights')}
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleOpenDrawer()}
              disabled={!contentReachable}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'popup.openDrawer')}
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => void handleOpenOptions()}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          {t(locale, 'popup.openOptions')}
        </button>
      </section>
    </main>
  );
}
