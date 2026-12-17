import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Cloud,
  Download,
  FileJson,
  FileText,
  Globe,
  Layers,
  Menu,
  Moon,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { browser } from 'wxt/browser';
import {
  DEFAULT_LOCALE,
  computeKnowledgeFacets,
  downloadTextFile,
  exportToAnkiTsv,
  exportToJson,
  exportToMarkdown,
  filterNotes,
  mergeNotesByLww,
  noteStorage,
  parseNotesFromJson,
  t,
  toggleLocaleValue,
  type MarkdownGroupBy,
} from '@/core';
import type {
  AnkiCard,
  BackgroundRequest,
  BackgroundResponse,
  Locale,
  NoteStatus,
  StudyNote,
  SyncStatusResponseData,
  ThemePreference,
} from '@/types';
import { STATUS_META_LIST } from '../content/statusMeta';
import { AISettingsPanel } from './AISettingsPanel';
import { NoteCard } from './NoteCard';
import { SyncSettingsPanel } from './SyncSettingsPanel';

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

function getDateStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

interface ToastMessage {
  kind: 'info' | 'success' | 'error';
  text: string;
  undoNoteId?: string;
}

export default function OptionsApp() {
  const [allNotesWithDeleted, setAllNotesWithDeleted] = useState<StudyNote[]>([]);
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState<'all' | NoteStatus>('all');
  const [domainFilter, setDomainFilter] = useState<'all' | string>('all');
  const [tagFilter, setTagFilter] = useState<'all' | string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [markdownGroupBy, setMarkdownGroupBy] = useState<MarkdownGroupBy>('page');

  const [activeView, setActiveView] = useState<'notes' | 'sync' | 'ai'>(() => {
    if (typeof window === 'undefined') return 'notes';
    if (window.location.hash === '#sync') return 'sync';
    if (window.location.hash === '#ai') return 'ai';
    return 'notes';
  });
  const [webdavEnabled, setWebdavEnabled] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [syncStatusKind, setSyncStatusKind] = useState<string>('idle');

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedTheme = resolveTheme(themePref);

  const loadData = useCallback(async () => {
    const [notes, settings] = await Promise.all([
      noteStorage.getAllNotes({ includeDeleted: true }),
      noteStorage.getSettings(),
    ]);
    setAllNotesWithDeleted(notes);
    setLocale(settings.locale);
    setThemePref(settings.theme);
    setWebdavEnabled(settings.webdav.enabled);
    setAiEnabled(settings.ai.enabled);
    setLoading(false);

    try {
      const resp = (await browser.runtime.sendMessage({
        type: 'SYNC_GET_STATUS',
      } satisfies BackgroundRequest)) as BackgroundResponse<SyncStatusResponseData>;
      if (resp?.ok) {
        setSyncStatusKind(resp.data.state.status);
      }
    } catch {
      // Ignore transient background wake errors
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const activeNotes = useMemo(
    () => allNotesWithDeleted.filter((n) => !n.deleted),
    [allNotesWithDeleted],
  );

  const facets = useMemo(() => computeKnowledgeFacets(activeNotes), [activeNotes]);

  const visibleNotes = useMemo(
    () =>
      filterNotes(activeNotes, {
        status: statusFilter,
        domain: domainFilter,
        tag: tagFilter,
        query: searchQuery,
      }),
    [activeNotes, statusFilter, domainFilter, tagFilter, searchQuery],
  );

  const hasActiveFilters =
    statusFilter !== 'all' ||
    domainFilter !== 'all' ||
    tagFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setStatusFilter('all');
    setDomainFilter('all');
    setTagFilter('all');
    setSearchQuery('');
  };

  const handleUpdateNote = async (
    id: string,
    patch: {
      status?: NoteStatus;
      comment?: string;
      tags?: string[];
      ankiCard?: AnkiCard | null;
    },
  ) => {
    const updated = await noteStorage.updateNote(id, patch);
    if (!updated) return;
    setAllNotesWithDeleted((prev) =>
      prev.map((n) => (n.id === id ? updated : n)),
    );
  };

  const handleDeleteNote = async (id: string) => {
    const deleted = await noteStorage.softDeleteNote(id);
    if (!deleted) return;
    setAllNotesWithDeleted((prev) =>
      prev.map((n) => (n.id === id ? deleted : n)),
    );
    setToast({
      kind: 'info',
      text: t(locale, 'options.softDeletedToast'),
      undoNoteId: id,
    });
  };

  const handleUndoDelete = async (id: string) => {
    const restored = await noteStorage.restoreNote(id);
    if (!restored) return;
    setAllNotesWithDeleted((prev) =>
      prev.map((n) => (n.id === id ? restored : n)),
    );
    setToast({ kind: 'success', text: t(locale, 'options.undoSuccessToast') });
  };

  const handleExportJson = () => {
    const json = exportToJson(allNotesWithDeleted);
    downloadTextFile(
      `web-study-workbench-backup-${getDateStamp()}.json`,
      json,
      'application/json;charset=utf-8',
    );
    setToast({
      kind: 'success',
      text: t(locale, 'options.exportJsonToast', { count: activeNotes.length }),
    });
  };

  const handleExportMarkdown = () => {
    const md = exportToMarkdown(visibleNotes, { groupBy: markdownGroupBy });
    downloadTextFile(
      `study-notes-${markdownGroupBy}-${getDateStamp()}.md`,
      md,
      'text/markdown;charset=utf-8',
    );
    setToast({
      kind: 'success',
      text: t(locale, 'options.exportMdToast', {
        count: visibleNotes.length,
        mode:
          markdownGroupBy === 'page'
            ? t(locale, 'options.groupByPage')
            : t(locale, 'options.groupByStatus'),
      }),
    });
  };

  const handleExportAnkiTsv = () => {
    const tsv = exportToAnkiTsv(visibleNotes);
    downloadTextFile(
      `anki-cards-${getDateStamp()}.tsv`,
      tsv,
      'text/tab-separated-values;charset=utf-8',
    );
    setToast({
      kind: 'success',
      text: t(locale, 'options.exportTsvToast', { count: visibleNotes.length }),
    });
  };

  const handleImportJsonFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const incoming = parseNotesFromJson(text);
      const mergeResult = mergeNotesByLww(allNotesWithDeleted, incoming);

      if (mergeResult.toUpsert.length > 0) {
        await noteStorage.upsertNotes(mergeResult.toUpsert);
        await loadData();
      }

      setToast({
        kind: 'success',
        text: t(locale, 'options.importSuccessToast', {
          added: mergeResult.added,
          updated: mergeResult.updated,
          skipped: mergeResult.skipped,
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'JSON import failed';
      setToast({ kind: 'error', text: msg });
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

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">
            <BookOpen className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-sm font-semibold leading-tight">Web Study</h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t(locale, 'options.kbSubtitle', { count: facets.total })}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label={t(locale, 'common.close')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Navigation Sections */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {/* View Switcher: Knowledge Base vs WebDAV Sync */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => {
              setActiveView('notes');
              setSidebarOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              activeView === 'notes'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'options.kbTitle')}
            </span>
            <span className="opacity-75">{facets.total}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('sync');
              setSidebarOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              activeView === 'sync'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'options.navSync')}
            </span>
            <span
              className={`h-2 w-2 rounded-full ${
                !webdavEnabled
                  ? 'bg-slate-300 dark:bg-slate-600'
                  : syncStatusKind === 'error'
                    ? 'bg-red-500'
                    : syncStatusKind === 'rate_limited'
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
              }`}
              title={webdavEnabled ? t(locale, 'options.navSync') : t(locale, 'popup.localMode')}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveView('ai');
              setSidebarOpen(false);
            }}
            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              activeView === 'ai'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'options.navAi')}
            </span>
            <span
              className={`h-2 w-2 rounded-full ${
                aiEnabled
                  ? 'bg-violet-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
              title={aiEnabled ? t(locale, 'ai.badgeEnabled') : t(locale, 'ai.badgeDisabled')}
            />
          </button>
        </div>

        {/* Learning Status */}
        <div>
          <p className="px-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
            {t(locale, 'options.sectionStatus')}
          </p>
          <div className="mt-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setActiveView('notes');
                setStatusFilter('all');
                setSidebarOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                activeView === 'notes' && statusFilter === 'all'
                  ? 'bg-slate-100 font-semibold text-slate-900 dark:bg-slate-800 dark:text-white'
                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span>{t(locale, 'options.allNotes')}</span>
              <span className="opacity-75">{facets.total}</span>
            </button>

            {(
              [
                ['question', t(locale, 'status.question.pending')],
                ['deep_dive', t(locale, 'status.deep_dive')],
                ['highlight', t(locale, 'status.highlight')],
                ['resolved', t(locale, 'status.resolved')],
              ] as const
            ).map(([statusKey, displayLabel]) => {
              const meta = STATUS_META_LIST.find((m) => m.value === statusKey)!;
              const active = activeView === 'notes' && statusFilter === statusKey;
              return (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => {
                    setActiveView('notes');
                    setStatusFilter(statusKey);
                    setSidebarOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className={`h-2 w-2 rounded-full ${meta.dotClass}`}
                      aria-hidden="true"
                    />
                    {displayLabel}
                  </span>
                  <span className="opacity-75">{facets.byStatus[statusKey]}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Website Domains */}
        <div>
          <div className="flex items-center justify-between px-2">
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              {t(locale, 'options.sectionDomains')}
            </p>
            {domainFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setDomainFilter('all')}
                className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {t(locale, 'common.clear')}
              </button>
            )}
          </div>

          <div className="mt-1.5 space-y-0.5">
            {facets.domains.length === 0 ? (
              <p className="px-2.5 py-1 text-xs text-slate-400">
                {t(locale, 'options.noDomains')}
              </p>
            ) : (
              facets.domains.map(({ domain, count }) => {
                const active = domainFilter === domain;
                return (
                  <button
                    key={domain}
                    type="button"
                    onClick={() => {
                      setActiveView('notes');
                      setDomainFilter(active ? 'all' : domain);
                      setSidebarOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                      active
                        ? 'bg-slate-900 font-medium text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
                      <Globe className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
                      <span className="truncate">{domain}</span>
                    </span>
                    <span className="shrink-0 opacity-75">{count}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Tags */}
        <div>
          <div className="flex items-center justify-between px-2">
            <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase dark:text-slate-500">
              {t(locale, 'options.sectionTags')}
            </p>
            {tagFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setTagFilter('all')}
                className="text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                {t(locale, 'common.clear')}
              </button>
            )}
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5 px-2">
            {facets.tags.length === 0 ? (
              <p className="text-xs text-slate-400">{t(locale, 'options.noTags')}</p>
            ) : (
              facets.tags.map(({ tag, count }) => {
                const active = tagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setActiveView('notes');
                      setTagFilter(active ? 'all' : tag);
                      setSidebarOpen(false);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs transition-colors ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                    }`}
                  >
                    <Tag className="h-3 w-3 opacity-60" aria-hidden="true" />
                    <span>{tag}</span>
                    <span className="opacity-65">{count}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </nav>

      {/* Footer Anki Counter */}
      <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
            {t(locale, 'options.ankiCardCount')}
          </span>
          <span className="font-semibold text-slate-800 dark:text-slate-200">
            {facets.ankiCardCount}
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <div
      data-wsw-theme={resolvedTheme}
      className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      {/* Hidden JSON File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportJsonFile(e)}
      />

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 max-w-[85vw] bg-white shadow-2xl dark:bg-slate-900">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Toolbar */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur-md lg:px-6 dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="打开筛选导航"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            {/* Full-Text Search */}
            <div className="relative min-w-[200px] flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(locale, 'options.searchPlaceholder')}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label={t(locale, 'common.clear')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Export / Import Actions */}
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Markdown Group Mode + Export */}
              <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
                <select
                  aria-label="Markdown group mode"
                  value={markdownGroupBy}
                  onChange={(e) =>
                    setMarkdownGroupBy(e.target.value as MarkdownGroupBy)
                  }
                  className="h-9 border-r border-slate-200 bg-transparent px-2 text-xs text-slate-700 focus:outline-none dark:border-slate-700 dark:text-slate-200"
                >
                  <option value="page" className="dark:bg-slate-900">
                    {t(locale, 'options.groupByPage')}
                  </option>
                  <option value="status" className="dark:bg-slate-900">
                    {t(locale, 'options.groupByStatus')}
                  </option>
                </select>
                <button
                  type="button"
                  onClick={handleExportMarkdown}
                  disabled={visibleNotes.length === 0}
                  className="inline-flex h-9 items-center gap-1.5 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  Markdown
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportAnkiTsv}
                disabled={visibleNotes.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Anki TSV
              </button>

              <button
                type="button"
                onClick={handleExportJson}
                disabled={allNotesWithDeleted.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, 'options.backupJson')}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {t(locale, 'options.importJson')}
              </button>

              <button
                type="button"
                onClick={handleToggleLocale}
                title={t(locale, 'common.switchLocale')}
                aria-label={t(locale, 'common.switchLocale')}
                className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 px-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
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
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Toast Banner */}
        {toast && (
          <div className="px-4 pt-3 lg:px-6">
            <div
              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                toast.kind === 'error'
                  ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-950/50 dark:text-red-200'
                  : toast.kind === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/50 dark:text-emerald-200'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <span>{toast.text}</span>
              <div className="flex items-center gap-2">
                {toast.undoNoteId && (
                  <button
                    type="button"
                    onClick={() => void handleUndoDelete(toast.undoNoteId!)}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white dark:bg-slate-100 dark:text-slate-900"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {t(locale, 'common.undo')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setToast(null)}
                  aria-label="关闭提示"
                  className="opacity-60 hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content: Notes Feed, WebDAV Sync, or AI Tutor Settings */}
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5 lg:px-6">
          {activeView === 'sync' ? (
            <SyncSettingsPanel locale={locale} onNotesMutated={loadData} />
          ) : activeView === 'ai' ? (
            <AISettingsPanel
              locale={locale}
              onConfigSaved={(cfg) => setAiEnabled(cfg.enabled)}
            />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t(locale, 'options.showingCount', {
                    visible: visibleNotes.length,
                    total: facets.total,
                  })}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    {t(locale, 'options.resetFilters')}
                  </button>
                )}
              </div>

              {loading ? (
                <div className="py-20 text-center text-sm text-slate-500">
                  {t(locale, 'options.loadingKb')}
                </div>
              ) : visibleNotes.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    {activeNotes.length === 0
                      ? t(locale, 'options.emptyKb')
                      : t(locale, 'options.emptyMatch')}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {activeNotes.length === 0
                      ? t(locale, 'options.emptyKbHint')
                      : t(locale, 'options.emptyMatchHint')}
                  </p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {visibleNotes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      locale={locale}
                      aiEnabled={aiEnabled}
                      onUpdateNote={handleUpdateNote}
                      onDeleteNote={handleDeleteNote}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
