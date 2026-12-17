import { useEffect, useState } from 'react';
import { BookOpen, ExternalLink } from 'lucide-react';
import { noteStorage } from '@/core';
import type { PageIndexEntry, ThemePreference } from '@/types';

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

/**
 * M2 lightweight global management landing page (opened from Popup).
 * Full cross-page search, status filtering, and JSON/Markdown export will be built in M3.
 */
export default function DashboardApp() {
  const [pages, setPages] = useState<PageIndexEntry[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    void Promise.all([noteStorage.listPageIndex(), noteStorage.getSettings()]).then(
      ([indexedPages, settings]) => {
        setPages(indexedPages.filter((p) => p.activeCount > 0));
        setTheme(resolveTheme(settings.theme));
      },
    );
  }, []);

  return (
    <div
      data-wsw-theme={theme}
      className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
    >
      <div className="mx-auto max-w-3xl px-6 py-10">
        <header className="flex items-center justify-between border-b border-slate-200 pb-5 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold">Web Study Workbench · 全量管理</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                已索引 {pages.length} 个学习页面（完整跨页检索、标签筛选与导入导出将在 M3 阶段上线）
              </p>
            </div>
          </div>
        </header>

        <section className="mt-6 space-y-3">
          {pages.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <p className="text-sm font-medium">还没有任何网页学习笔记</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                打开任意网页并划词高亮后，这里会按页面汇总你的全部笔记。
              </p>
            </div>
          ) : (
            pages.map((entry) => (
              <a
                key={entry.url}
                href={entry.url}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {entry.pageTitle || entry.url}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {entry.url}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {entry.activeCount} 条笔记
                  </span>
                  <ExternalLink className="h-4 w-4 text-slate-400" aria-hidden="true" />
                </div>
              </a>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
