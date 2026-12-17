import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Moon,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { NoteStatus, StudyNote } from '@/types';
import { STATUS_META_LIST, STATUS_META_MAP } from './statusMeta';

export interface DrawerProps {
  open: boolean;
  isMobile: boolean;
  resolvedTheme: 'light' | 'dark';
  notes: StudyNote[];
  orphanedIds: ReadonlySet<string>;
  onToggleOpen: (open: boolean) => void;
  onToggleTheme: () => void;
  onLocateNote: (note: StudyNote) => void;
  onUpdateStatus: (noteId: string, status: NoteStatus) => void;
  onDeleteNote: (noteId: string) => void;
}

type FilterStatus = 'all' | NoteStatus;

export function Drawer({
  open,
  isMobile,
  resolvedTheme,
  notes,
  orphanedIds,
  onToggleOpen,
  onToggleTheme,
  onLocateNote,
  onUpdateStatus,
  onDeleteNote,
}: DrawerProps) {
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [edgeCollapsed, setEdgeCollapsed] = useState(false);

  const counts = useMemo(() => {
    const map: Record<NoteStatus, number> = {
      highlight: 0,
      question: 0,
      deep_dive: 0,
      resolved: 0,
    };
    for (const note of notes) {
      map[note.status] += 1;
    }
    return map;
  }, [notes]);

  const filteredNotes = useMemo(() => {
    if (filter === 'all') return notes;
    return notes.filter((n) => n.status === filter);
  }, [notes, filter]);

  const unresolvedQuestionCount = counts.question;

  return (
    <>
      {/* Minimalist Collapsible Floating Edge Button */}
      {!open && (
        <div
          data-wsw-fab="true"
          className={`pointer-events-auto fixed z-20 flex items-center ${
            isMobile ? 'right-2 bottom-20' : 'top-1/2 right-0 -translate-y-1/2'
          }`}
        >
          {edgeCollapsed ? (
            <button
              type="button"
              onClick={() => setEdgeCollapsed(false)}
              title="展开学习工作台入口"
              aria-label="展开学习工作台入口"
              className="relative flex h-11 w-6 items-center justify-center rounded-l-xl border border-r-0 border-slate-200 bg-white/95 text-slate-600 shadow-lg backdrop-blur-md transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              {unresolvedQuestionCount > 0 && (
                <span
                  data-wsw-question-badge="true"
                  className="absolute -top-1.5 -left-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-orange-500 px-1 text-[10px] font-bold text-white shadow"
                >
                  {unresolvedQuestionCount}
                </span>
              )}
            </button>
          ) : (
            <div className="flex items-center overflow-hidden rounded-l-xl border border-r-0 border-slate-200 bg-white/95 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/95">
              <button
                type="button"
                onClick={() => onToggleOpen(true)}
                title={`打开学习笔记抽屉（当前页 ${notes.length} 条笔记）`}
                aria-label="打开学习笔记抽屉"
                className="relative flex min-h-[44px] items-center gap-2 px-3 py-2 text-slate-800 transition-colors hover:bg-slate-50 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <BookOpen className="h-4 w-4 text-amber-500" aria-hidden="true" />
                {unresolvedQuestionCount > 0 ? (
                  <span
                    data-wsw-question-badge="true"
                    className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-orange-500 px-1.5 text-xs font-semibold text-white"
                  >
                    {unresolvedQuestionCount}
                  </span>
                ) : (
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {notes.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setEdgeCollapsed(true)}
                title="收起到边缘"
                aria-label="收起到边缘"
                className="flex min-h-[44px] w-6 items-center justify-center border-l border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Backdrop for mobile bottom sheet */}
      {open && isMobile && (
        <div
          className="pointer-events-auto fixed inset-0 z-30 bg-slate-950/35 backdrop-blur-[1px]"
          onClick={() => onToggleOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Responsive Drawer Panel */}
      {open && (
        <aside
          data-wsw-drawer="true"
          data-wsw-drawer-mode={isMobile ? 'bottom' : 'right'}
          aria-label="网页学习工作台"
          className={`pointer-events-auto fixed z-40 flex flex-col border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 ${
            isMobile
              ? 'inset-x-0 bottom-0 h-[62vh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]'
              : 'top-0 right-0 h-full w-[380px] max-w-[92vw] border-l'
          }`}
        >
          {/* Mobile sheet visual handle */}
          {isMobile && (
            <div className="flex justify-center pt-2 pb-1">
              <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
            </div>
          )}

          {/* Header */}
          <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <h2 className="text-sm font-semibold">本页学习笔记</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {notes.length}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleTheme}
                title={resolvedTheme === 'dark' ? '切换浅色模式' : '切换深色模式'}
                aria-label="切换浅色或深色主题"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                title="关闭抽屉"
                aria-label="关闭抽屉"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                filter === 'all'
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              全部 ({notes.length})
            </button>
            {STATUS_META_LIST.map((meta) => {
              const active = filter === meta.value;
              return (
                <button
                  key={meta.value}
                  type="button"
                  onClick={() => setFilter(meta.value)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? meta.activeButtonClass
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${active ? 'bg-current' : meta.dotClass}`}
                    aria-hidden="true"
                  />
                  {meta.shortLabel} ({counts[meta.value]})
                </button>
              );
            })}
          </div>

          {/* Note List */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {filteredNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-700">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {notes.length === 0 ? '本页还没有学习笔记' : '当前筛选下暂无笔记'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  在网页中划词选中文本，即可一键高亮与记录思考。
                </p>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const meta = STATUS_META_MAP[note.status];
                const isOrphaned = orphanedIds.has(note.id);
                return (
                  <article
                    key={note.id}
                    data-wsw-note-card={note.id}
                    onClick={() => onLocateNote(note)}
                    className={`group cursor-pointer rounded-xl border border-slate-200 border-l-4 bg-white p-3 transition-colors hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-700/90 dark:bg-slate-800/60 dark:hover:border-slate-600 dark:hover:bg-slate-800 ${meta.borderAccentClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.pillClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </span>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isOrphaned && (
                          <span
                            title="原文可能已变动，无法定位到页面文本"
                            className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                          >
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            原文变动
                          </span>
                        )}
                        {note.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(note.id, 'resolved')}
                            title="标为已掌握"
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                          >
                            已掌握
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteNote(note.id)}
                          title="删除笔记"
                          aria-label="删除笔记"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <blockquote className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                      “{note.anchor.quote}”
                    </blockquote>

                    {note.comment && (
                      <p className="mt-2 rounded-lg bg-slate-100/80 px-2.5 py-1.5 text-xs text-slate-700 dark:bg-slate-900/70 dark:text-slate-300">
                        {note.comment}
                      </p>
                    )}

                    {note.tags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {note.tags.map((tag) => (
                          <span
                            key={tag}
                            className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-700/80 dark:text-slate-300"
                          >
                            <Tag className="h-2.5 w-2.5" aria-hidden="true" />
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </aside>
      )}
    </>
  );
}
