import { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { extractDomain, getStatusLabel, startAIStream, t } from '@/core';
import type { AnkiCard, Locale, NoteStatus, StudyNote } from '@/types';
import { STATUS_META_LIST, STATUS_META_MAP } from '../content/statusMeta';

export interface NoteCardProps {
  note: StudyNote;
  locale: Locale;
  aiEnabled?: boolean;
  onUpdateNote: (
    id: string,
    patch: {
      status?: NoteStatus;
      comment?: string;
      tags?: string[];
      ankiCard?: AnkiCard | null;
    },
  ) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
}

function formatDateTime(ts: number): string {
  const date = new Date(ts);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

export function NoteCard({
  note,
  locale,
  aiEnabled = false,
  onUpdateNote,
  onDeleteNote,
}: NoteCardProps) {
  const [comment, setComment] = useState(note.comment);
  const [commentDirty, setCommentDirty] = useState(false);

  const [tagInput, setTagInput] = useState('');

  const hasAnkiCard = Boolean(
    note.ankiCard && (note.ankiCard.front.trim() || note.ankiCard.back.trim()),
  );
  const [ankiOpen, setAnkiOpen] = useState(hasAnkiCard);
  const [ankiFront, setAnkiFront] = useState(note.ankiCard?.front ?? '');
  const [ankiBack, setAnkiBack] = useState(note.ankiCard?.back ?? '');
  const [ankiDirty, setAnkiDirty] = useState(false);
  const [aiCardLoading, setAiCardLoading] = useState(false);
  const [aiCardError, setAiCardError] = useState<string | null>(null);

  useEffect(() => {
    setComment(note.comment);
    setCommentDirty(false);
  }, [note.id, note.comment]);

  useEffect(() => {
    setAnkiFront(note.ankiCard?.front ?? '');
    setAnkiBack(note.ankiCard?.back ?? '');
    setAnkiDirty(false);
  }, [note.id, note.ankiCard?.front, note.ankiCard?.back]);

  const statusMeta = STATUS_META_MAP[note.status];
  const domain = extractDomain(note.url);

  const handleSaveComment = async () => {
    await onUpdateNote(note.id, { comment: comment.trim() });
    setCommentDirty(false);
  };

  const handleAddTag = async () => {
    const cleaned = tagInput.trim();
    if (!cleaned) return;
    if (!note.tags.includes(cleaned)) {
      await onUpdateNote(note.id, { tags: [...note.tags, cleaned] });
    }
    setTagInput('');
  };

  const handleRemoveTag = async (tag: string) => {
    await onUpdateNote(note.id, { tags: note.tags.filter((t) => t !== tag) });
  };

  const handlePrefillAnki = () => {
    const defaultFront = note.pageTitle.trim()
      ? `${note.anchor.quote}\n（${note.pageTitle.trim()}）`
      : note.anchor.quote;
    setAnkiFront(defaultFront);
    setAnkiBack(comment.trim());
    setAnkiOpen(true);
    setAnkiDirty(true);
  };

  const handleSaveAnki = async () => {
    const front = ankiFront.trim();
    const back = ankiBack.trim();
    if (!front && !back) {
      await onUpdateNote(note.id, { ankiCard: null });
    } else {
      await onUpdateNote(note.id, { ankiCard: { front, back } });
    }
    setAnkiDirty(false);
  };

  const handleClearAnki = async () => {
    setAnkiFront('');
    setAnkiBack('');
    setAnkiDirty(false);
    await onUpdateNote(note.id, { ankiCard: null });
  };

  const handleAIGenerateAnki = () => {
    if (aiCardLoading) return;
    setAiCardLoading(true);
    setAiCardError(null);
    setAnkiOpen(true);

    startAIStream(
      {
        task: 'generate_anki',
        quote: note.anchor.quote,
        context: `${note.anchor.prefix}${note.anchor.quote}${note.anchor.suffix}`,
        comment: comment.trim(),
        pageTitle: note.pageTitle,
      },
      {
        onDelta: () => {},
        onDone: ({ suggestedAnkiCard, fullText }) => {
          setAiCardLoading(false);
          if (suggestedAnkiCard) {
            setAnkiFront(suggestedAnkiCard.front);
            setAnkiBack(suggestedAnkiCard.back);
            setAnkiDirty(false);
            void onUpdateNote(note.id, { ankiCard: suggestedAnkiCard });
          } else {
            setAiCardError(
              fullText
                ? 'AI 未返回标准正反面格式，请手动微调。'
                : 'AI 返回内容为空，请重试。',
            );
          }
        },
        onError: (err) => {
          setAiCardLoading(false);
          setAiCardError(err);
        },
      },
    );
  };

  return (
    <article
      className={`rounded-2xl border border-slate-200 border-l-4 bg-white p-4 shadow-xs transition-shadow hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 ${statusMeta.borderAccentClass}`}
    >
      {/* Top Meta Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            <Globe className="h-3 w-3 shrink-0" aria-hidden="true" />
            {domain}
          </span>
          <a
            href={note.url}
            target="_blank"
            rel="noreferrer"
            title={`跳转原网页：${note.url}`}
            className="inline-flex min-w-0 items-center gap-1 truncate text-xs font-medium text-slate-700 hover:text-slate-950 hover:underline dark:text-slate-300 dark:hover:text-white"
          >
            <span className="truncate">{note.pageTitle || note.url}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {formatDateTime(note.updatedAt)}
          </span>
          <button
            type="button"
            onClick={() => void onDeleteNote(note.id)}
            title="软删除笔记"
            aria-label="删除笔记"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Status Switcher Row */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {STATUS_META_LIST.map((meta) => {
          const active = note.status === meta.value;
          return (
            <button
              key={meta.value}
              type="button"
              onClick={() => {
                if (!active) void onUpdateNote(note.id, { status: meta.value });
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? meta.activeButtonClass
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${active ? 'bg-current' : meta.dotClass}`}
                aria-hidden="true"
              />
              {getStatusLabel(locale, meta.value, false)}
            </button>
          );
        })}

        {hasAnkiCard && (
          <span className="ml-auto inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
            <Layers className="h-3 w-3" aria-hidden="true" />
            {t(locale, 'card.ankiBadge')}
          </span>
        )}
      </div>

      {/* Quoted Source Passage */}
      <blockquote className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-800 dark:bg-slate-800/70 dark:text-slate-100">
        “{note.anchor.quote}”
      </blockquote>

      {/* Inline Comment Editor */}
      <div className="mt-3">
        <div className="flex items-center justify-between">
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t(locale, 'card.commentLabel')}
          </label>
          {commentDirty && (
            <button
              type="button"
              onClick={() => void handleSaveComment()}
              className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-0.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {t(locale, 'card.saveComment')}
            </button>
          )}
        </div>
        <textarea
          rows={2}
          value={comment}
          onChange={(e) => {
            setComment(e.target.value);
            setCommentDirty(true);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && commentDirty) {
              e.preventDefault();
              void handleSaveComment();
            }
          }}
          placeholder={t(locale, 'card.commentPlaceholder')}
          className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-500"
        />
      </div>

      {/* Tags Row */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        {note.tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Tag className="h-3 w-3 text-slate-400" aria-hidden="true" />
            {tag}
            <button
              type="button"
              onClick={() => void handleRemoveTag(tag)}
              aria-label={`移除标签 ${tag}`}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}

        <div className="inline-flex items-center gap-1">
          <input
            type="text"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleAddTag();
              }
            }}
            placeholder={t(locale, 'card.addTagPlaceholder')}
            className="w-24 rounded-md border border-dashed border-slate-300 bg-transparent px-2 py-0.5 text-xs text-slate-800 placeholder:text-slate-400 focus:w-32 focus:border-slate-500 focus:outline-none dark:border-slate-700 dark:text-slate-100"
          />
          {tagInput.trim() && (
            <button
              type="button"
              onClick={() => void handleAddTag()}
              aria-label={t(locale, 'card.addTagPlaceholder')}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Anki Card Editor Section */}
      <div className="mt-3 border-t border-slate-100 pt-2.5 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setAnkiOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <Layers className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
            <span>{t(locale, 'card.ankiSection')}</span>
            {ankiOpen ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <div className="flex items-center gap-1.5">
            {aiEnabled && (
              <button
                type="button"
                disabled={aiCardLoading}
                onClick={handleAIGenerateAnki}
                className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 hover:bg-violet-100 disabled:opacity-50 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25"
              >
                {aiCardLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                )}
                {aiCardLoading
                  ? t(locale, 'card.aiMakingCard')
                  : t(locale, 'card.aiMakeCard')}
              </button>
            )}

            <button
              type="button"
              onClick={handlePrefillAnki}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
            >
              {t(locale, 'card.prefillAnki')}
            </button>
          </div>
        </div>

        {aiCardError && (
          <p className="mt-1.5 text-[11px] text-red-600 dark:text-red-400">
            {aiCardError}
          </p>
        )}

        {ankiOpen && (
          <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t(locale, 'card.ankiFrontLabel')}
              </label>
              <textarea
                rows={2}
                value={ankiFront}
                onChange={(e) => {
                  setAnkiFront(e.target.value);
                  setAnkiDirty(true);
                }}
                placeholder={t(locale, 'card.ankiFrontPlaceholder')}
                className="mt-1 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-100 dark:focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t(locale, 'card.ankiBackLabel')}
              </label>
              <textarea
                rows={2}
                value={ankiBack}
                onChange={(e) => {
                  setAnkiBack(e.target.value);
                  setAnkiDirty(true);
                }}
                placeholder={t(locale, 'card.ankiBackPlaceholder')}
                className="mt-1 w-full resize-y rounded-lg border border-slate-200 bg-slate-50/60 px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/50 dark:text-slate-100 dark:focus:border-indigo-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 sm:col-span-2">
              {hasAnkiCard && (
                <button
                  type="button"
                  onClick={() => void handleClearAnki()}
                  className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  {t(locale, 'card.clearCard')}
                </button>
              )}
              <button
                type="button"
                disabled={!ankiDirty}
                onClick={() => void handleSaveAnki()}
                className={`inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                  ankiDirty
                    ? 'bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400'
                    : 'cursor-default bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                }`}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {ankiDirty ? t(locale, 'card.saveCard') : t(locale, 'card.cardSynced')}
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
