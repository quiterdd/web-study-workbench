import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  Moon,
  Sparkles,
  Square,
  Sun,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  getStatusLabel,
  startAIStream,
  t,
  type ActiveAIStreamHandle,
} from '@/core';
import type { AnkiCard, Locale, NoteStatus, StudyNote } from '@/types';
import { STATUS_META_LIST, STATUS_META_MAP } from './statusMeta';

export interface DrawerProps {
  open: boolean;
  isMobile: boolean;
  resolvedTheme: 'light' | 'dark';
  aiEnabled: boolean;
  locale: Locale;
  pageTitle: string;
  notes: StudyNote[];
  orphanedIds: ReadonlySet<string>;
  onToggleOpen: (open: boolean) => void;
  onToggleTheme: () => void;
  onToggleLocale: () => void;
  onLocateNote: (note: StudyNote) => void;
  onUpdateStatus: (noteId: string, status: NoteStatus) => void;
  onSaveAnkiCard: (noteId: string, card: AnkiCard) => void;
  onDeleteNote: (noteId: string) => void;
}

type FilterStatus = 'all' | NoteStatus;

export function Drawer({
  open,
  isMobile,
  resolvedTheme,
  aiEnabled,
  locale,
  pageTitle,
  notes,
  orphanedIds,
  onToggleOpen,
  onToggleTheme,
  onToggleLocale,
  onLocateNote,
  onUpdateStatus,
  onSaveAnkiCard,
  onDeleteNote,
}: DrawerProps) {
  const [filter, setFilter] = useState<FilterStatus>('all');
  const [edgeCollapsed, setEdgeCollapsed] = useState(false);

  // 【本页清障】批量解惑 streaming state
  const [batchPanelOpen, setBatchPanelOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchStreaming, setBatchStreaming] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const batchStreamRef = useRef<ActiveAIStreamHandle | null>(null);

  // 【一键制卡】per-note state
  const [generatingCardNoteId, setGeneratingCardNoteId] = useState<string | null>(null);
  const [cardErrorByNote, setCardErrorByNote] = useState<Record<string, string>>({});
  const cardStreamRef = useRef<ActiveAIStreamHandle | null>(null);

  useEffect(() => {
    return () => {
      batchStreamRef.current?.cancel();
      cardStreamRef.current?.cancel();
    };
  }, []);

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

  const questionNotes = useMemo(
    () => notes.filter((n) => n.status === 'question'),
    [notes],
  );

  const filteredNotes = useMemo(() => {
    if (filter === 'all') return notes;
    return notes.filter((n) => n.status === filter);
  }, [notes, filter]);

  const unresolvedQuestionCount = counts.question;

  const stopBatchClear = () => {
    batchStreamRef.current?.cancel();
    batchStreamRef.current = null;
    setBatchStreaming(false);
  };

  const handleBatchClearQuestions = () => {
    if (questionNotes.length === 0) return;
    stopBatchClear();
    setBatchPanelOpen(true);
    setBatchText('');
    setBatchError(null);
    setBatchStreaming(true);

    batchStreamRef.current = startAIStream(
      {
        task: 'batch_clear',
        quote: questionNotes.map((q) => q.anchor.quote).join('\n'),
        pageTitle,
        questions: questionNotes.map((q, idx) => ({
          index: idx + 1,
          quote: q.anchor.quote,
          context: `${q.anchor.prefix}${q.anchor.quote}${q.anchor.suffix}`,
          comment: q.comment,
        })),
      },
      {
        onDelta: (_delta, accumulated) => {
          setBatchText(accumulated);
        },
        onDone: ({ fullText }) => {
          setBatchText(fullText);
          setBatchStreaming(false);
          batchStreamRef.current = null;
        },
        onError: (err) => {
          setBatchError(err);
          setBatchStreaming(false);
          batchStreamRef.current = null;
        },
      },
    );
  };

  const handleGenerateAnkiCard = (note: StudyNote) => {
    cardStreamRef.current?.cancel();
    setGeneratingCardNoteId(note.id);
    setCardErrorByNote((prev) => {
      const next = { ...prev };
      delete next[note.id];
      return next;
    });

    cardStreamRef.current = startAIStream(
      {
        task: 'generate_anki',
        quote: note.anchor.quote,
        context: `${note.anchor.prefix}${note.anchor.quote}${note.anchor.suffix}`,
        comment: note.comment,
        pageTitle: note.pageTitle || pageTitle,
      },
      {
        onDelta: () => {},
        onDone: ({ suggestedAnkiCard }) => {
          setGeneratingCardNoteId(null);
          cardStreamRef.current = null;
          if (suggestedAnkiCard) {
            onSaveAnkiCard(note.id, suggestedAnkiCard);
          } else {
            setCardErrorByNote((prev) => ({
              ...prev,
              [note.id]: '未能解析为标准卡片格式，请重试。',
            }));
          }
        },
        onError: (err) => {
          setGeneratingCardNoteId(null);
          cardStreamRef.current = null;
          setCardErrorByNote((prev) => ({
            ...prev,
            [note.id]: err,
          }));
        },
      },
    );
  };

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
          <header className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <h2 className="text-sm font-semibold">{t(locale, 'drawer.title')}</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {notes.length}
              </span>
            </div>

            <div className="flex items-center gap-1">
              {/* 【本页清障】批量解惑 — strictly hidden when AI is disabled */}
              {aiEnabled && unresolvedQuestionCount > 0 && (
                <button
                  type="button"
                  data-wsw-ai-batch-clear="true"
                  onClick={handleBatchClearQuestions}
                  disabled={batchStreaming}
                  title={t(locale, 'drawer.batchClearTitle')}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-2.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-60 dark:bg-violet-500 dark:hover:bg-violet-400"
                >
                  {batchStreaming ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t(locale, 'drawer.batchClear', { count: unresolvedQuestionCount })}
                </button>
              )}

              <button
                type="button"
                onClick={onToggleLocale}
                title={t(locale, 'common.switchLocale')}
                aria-label={t(locale, 'common.switchLocale')}
                className="inline-flex h-8 items-center justify-center rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                {t(locale, 'common.localeShort')}
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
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
              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                title={t(locale, 'common.close')}
                aria-label={t(locale, 'common.close')}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </header>

          {/* 【本页清障】Streaming Answer Panel */}
          {aiEnabled && batchPanelOpen && (
            <div className="border-b border-violet-200 bg-violet-50/70 p-3 dark:border-violet-500/30 dark:bg-violet-950/30">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-800 dark:text-violet-300">
                  {batchStreaming ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {t(locale, 'drawer.batchClearHeader')}
                </span>
                <div className="flex items-center gap-1">
                  {batchStreaming && (
                    <button
                      type="button"
                      onClick={stopBatchClear}
                      className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-violet-700 hover:bg-violet-100 dark:text-violet-300 dark:hover:bg-violet-900/50"
                    >
                      <Square className="h-3 w-3" aria-hidden="true" />
                      {t(locale, 'common.stop')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      stopBatchClear();
                      setBatchPanelOpen(false);
                    }}
                    aria-label={t(locale, 'common.close')}
                    className="rounded p-1 text-violet-500 hover:bg-violet-100 dark:hover:bg-violet-900/50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-2 max-h-48 overflow-y-auto rounded-lg bg-white/90 px-2.5 py-2 text-xs leading-relaxed whitespace-pre-wrap text-slate-800 dark:bg-slate-900/90 dark:text-slate-100">
                {batchError ? (
                  <span className="text-red-600 dark:text-red-400">{batchError}</span>
                ) : batchText ? (
                  batchText
                ) : (
                  <span className="text-slate-400">
                    {t(locale, 'drawer.batchClearStreaming')}
                  </span>
                )}
              </div>
            </div>
          )}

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
              {t(locale, 'common.all')} ({notes.length})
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
                  {getStatusLabel(locale, meta.value, true)} ({counts[meta.value]})
                </button>
              );
            })}
          </div>

          {/* Note List */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {filteredNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 py-10 text-center dark:border-slate-700">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {notes.length === 0
                    ? t(locale, 'drawer.emptyPage')
                    : t(locale, 'drawer.emptyFilter')}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t(locale, 'drawer.emptyHint')}
                </p>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const meta = STATUS_META_MAP[note.status];
                const isOrphaned = orphanedIds.has(note.id);
                const hasAnkiCard = Boolean(
                  note.ankiCard &&
                    (note.ankiCard.front.trim() || note.ankiCard.back.trim()),
                );
                const isMakingCard = generatingCardNoteId === note.id;
                const cardErr = cardErrorByNote[note.id];

                return (
                  <article
                    key={note.id}
                    data-wsw-note-card={note.id}
                    onClick={() => onLocateNote(note)}
                    className={`group cursor-pointer rounded-xl border border-slate-200 border-l-4 bg-white p-3 transition-colors hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-700/90 dark:bg-slate-800/60 dark:hover:border-slate-600 dark:hover:bg-slate-800 ${meta.borderAccentClass}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${meta.pillClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                          {getStatusLabel(locale, meta.value, false)}
                        </span>
                        {hasAnkiCard && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                            <Layers className="h-2.5 w-2.5" aria-hidden="true" />
                            Anki
                          </span>
                        )}
                      </div>

                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isOrphaned && (
                          <span
                            title={t(locale, 'drawer.orphanedTitle')}
                            className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                          >
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            {t(locale, 'drawer.orphaned')}
                          </span>
                        )}
                        {aiEnabled && (
                          <button
                            type="button"
                            disabled={isMakingCard}
                            onClick={() => handleGenerateAnkiCard(note)}
                            title={t(locale, 'popover.makeCard')}
                            className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-violet-700 hover:bg-violet-50 disabled:opacity-50 dark:text-violet-300 dark:hover:bg-violet-950/50"
                          >
                            {isMakingCard ? (
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                            )}
                            {isMakingCard
                              ? t(locale, 'drawer.makingCardShort')
                              : t(locale, 'drawer.makeCardShort')}
                          </button>
                        )}
                        {note.status !== 'resolved' && (
                          <button
                            type="button"
                            onClick={() => onUpdateStatus(note.id, 'resolved')}
                            title={t(locale, 'drawer.markResolved')}
                            className="rounded px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/50"
                          >
                            {t(locale, 'drawer.markResolved')}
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

                    {hasAnkiCard && (
                      <div className="mt-2 rounded-lg border border-indigo-200/70 bg-indigo-50/60 px-2.5 py-1.5 text-[11px] dark:border-indigo-500/30 dark:bg-indigo-500/10">
                        <p className="text-slate-800 dark:text-slate-100">
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                            Q：
                          </span>
                          {note.ankiCard!.front}
                        </p>
                        <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                          <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                            A：
                          </span>
                          {note.ankiCard!.back}
                        </p>
                      </div>
                    )}

                    {cardErr && (
                      <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
                        {cardErr}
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
