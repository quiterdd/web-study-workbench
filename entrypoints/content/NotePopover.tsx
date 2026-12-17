import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Layers,
  Loader2,
  Plus,
  Sparkles,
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
import { computeFloatingPosition, type ViewportRect } from './positioning';
import { STATUS_META_LIST } from './statusMeta';

export interface NotePopoverProps {
  note: StudyNote | null;
  anchorRect: ViewportRect | null;
  isMobile: boolean;
  aiEnabled: boolean;
  locale: Locale;
  onUpdateNote: (
    noteId: string,
    patch: {
      status?: NoteStatus;
      comment?: string;
      tags?: string[];
      ankiCard?: AnkiCard | null;
    },
  ) => Promise<void> | void;
  onDeleteNote: (noteId: string) => Promise<void> | void;
  onClose: () => void;
}

const POPOVER_ESTIMATED_SIZE = { width: 332, height: 300 };

export function NotePopover({
  note,
  anchorRect,
  isMobile,
  aiEnabled,
  locale,
  onUpdateNote,
  onDeleteNote,
  onClose,
}: NotePopoverProps) {
  const [comment, setComment] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [dirty, setDirty] = useState(false);

  const [aiCardLoading, setAiCardLoading] = useState(false);
  const [aiCardError, setAiCardError] = useState<string | null>(null);
  const streamRef = useRef<ActiveAIStreamHandle | null>(null);

  useEffect(() => {
    streamRef.current?.cancel();
    streamRef.current = null;
    setAiCardLoading(false);
    setAiCardError(null);
    if (note) {
      setComment(note.comment);
      setTagInput('');
      setDirty(false);
    }
    return () => {
      streamRef.current?.cancel();
      streamRef.current = null;
    };
  }, [note?.id, note?.comment]);

  if (!note || !anchorRect) {
    return null;
  }

  const handleStatusChange = (status: NoteStatus) => {
    if (status === note.status) return;
    void onUpdateNote(note.id, { status });
  };

  const handleSaveComment = () => {
    void onUpdateNote(note.id, { comment: comment.trim() });
    setDirty(false);
  };

  const handleAddTag = () => {
    const cleaned = tagInput.trim();
    if (!cleaned) return;
    if (!note.tags.includes(cleaned)) {
      void onUpdateNote(note.id, { tags: [...note.tags, cleaned] });
    }
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    void onUpdateNote(note.id, {
      tags: note.tags.filter((t) => t !== tagToRemove),
    });
  };

  const handleGenerateAnkiCard = () => {
    if (aiCardLoading) return;
    setAiCardLoading(true);
    setAiCardError(null);

    streamRef.current?.cancel();
    streamRef.current = startAIStream(
      {
        task: 'generate_anki',
        quote: note.anchor.quote,
        context: `${note.anchor.prefix}${note.anchor.quote}${note.anchor.suffix}`,
        comment: comment.trim(),
        pageTitle: note.pageTitle,
      },
      {
        onDelta: () => {},
        onDone: ({ suggestedAnkiCard }) => {
          setAiCardLoading(false);
          streamRef.current = null;
          if (suggestedAnkiCard) {
            void onUpdateNote(note.id, { ankiCard: suggestedAnkiCard });
          } else {
            setAiCardError(t(locale, 'popover.cardParseFailed'));
          }
        },
        onError: (err) => {
          setAiCardLoading(false);
          streamRef.current = null;
          setAiCardError(err);
        },
      },
    );
  };

  const desktopPos = !isMobile
    ? computeFloatingPosition(
        anchorRect,
        POPOVER_ESTIMATED_SIZE,
        {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        { preferredPlacement: 'bottom', gap: 10, margin: 12 },
      )
    : null;

  const containerStyle: React.CSSProperties = isMobile
    ? {
        position: 'fixed',
        left: '12px',
        right: '12px',
        bottom: 'max(12px, env(safe-area-inset-bottom))',
      }
    : {
        position: 'fixed',
        top: `${desktopPos!.top}px`,
        left: `${desktopPos!.left}px`,
        width: '332px',
      };

  const hasAnkiCard = Boolean(
    note.ankiCard && (note.ankiCard.front.trim() || note.ankiCard.back.trim()),
  );

  return (
    <div
      data-wsw-popover="true"
      style={containerStyle}
      className="pointer-events-auto z-40 rounded-xl border border-slate-200 bg-white/98 p-3 text-slate-900 shadow-2xl backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/98 dark:text-slate-100"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <p className="line-clamp-2 border-l-2 border-slate-300 pl-2 text-xs text-slate-600 dark:border-slate-600 dark:text-slate-300">
          {note.anchor.quote}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="关闭气泡卡片"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* 4-Status Switcher */}
      <div className="mt-2.5 grid grid-cols-4 gap-1">
        {STATUS_META_LIST.map((meta) => {
          const active = note.status === meta.value;
          return (
            <button
              key={meta.value}
              type="button"
              onClick={() => handleStatusChange(meta.value)}
              className={`inline-flex min-h-[34px] items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors ${
                active
                  ? meta.activeButtonClass
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${active ? 'bg-current' : meta.dotClass}`}
                aria-hidden="true"
              />
              {getStatusLabel(locale, meta.value, true)}
            </button>
          );
        })}
      </div>

      {/* Comment Editor */}
      <div className="mt-2.5">
        <textarea
          rows={3}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setDirty(true);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              e.preventDefault();
              handleSaveComment();
            }
          }}
          placeholder={t(locale, 'popover.commentPlaceholder')}
          className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-500 dark:focus:bg-slate-800"
        />
      </div>

      {/* Anki Card Preview (when present) */}
      {hasAnkiCard && (
        <div className="mt-2 rounded-lg border border-indigo-200/80 bg-indigo-50/70 px-2.5 py-2 text-[11px] dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <div className="flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-300">
            <Layers className="h-3 w-3" aria-hidden="true" />
            {t(locale, 'popover.ankiGenerated')}
          </div>
          <p className="mt-1 text-slate-800 dark:text-slate-100">
            <span className="font-medium">Q：</span>
            {note.ankiCard!.front}
          </p>
          <p className="mt-0.5 text-slate-600 dark:text-slate-300">
            <span className="font-medium">A：</span>
            {note.ankiCard!.back}
          </p>
        </div>
      )}

      {aiCardError && (
        <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
          {aiCardError}
        </p>
      )}

      {/* Tags */}
      <div className="mt-2">
        <div className="flex flex-wrap items-center gap-1">
          {note.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Tag className="h-3 w-3 text-slate-400" aria-hidden="true" />
              {tag}
              <button
                type="button"
                aria-label={`移除标签 ${tag}`}
                onClick={() => handleRemoveTag(tag)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>

        <div className="mt-1.5 flex items-center gap-1">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddTag();
              }
            }}
            placeholder={t(locale, 'popover.tagPlaceholder')}
            className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          <button
            type="button"
            onClick={handleAddTag}
            aria-label={t(locale, 'popover.tagPlaceholder')}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
        <button
          type="button"
          onClick={() => void onDeleteNote(note.id)}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          {t(locale, 'common.delete')}
        </button>

        <div className="flex items-center gap-1.5">
          {/* 【一键制卡】 — strictly hidden when AI is disabled */}
          {aiEnabled && (
            <button
              type="button"
              data-wsw-ai-make-card="true"
              disabled={aiCardLoading}
              onClick={handleGenerateAnkiCard}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-50 px-2.5 py-1 text-xs font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25"
            >
              {aiCardLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {aiCardLoading
                ? t(locale, 'popover.makingCard')
                : hasAnkiCard
                  ? t(locale, 'popover.remakeCard')
                  : t(locale, 'popover.makeCard')}
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveComment}
            disabled={!dirty}
            className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
              dirty
                ? 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                : 'cursor-default bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
            }`}
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {dirty ? t(locale, 'common.save') : t(locale, 'common.saved')}
          </button>
        </div>
      </div>
    </div>
  );
}
