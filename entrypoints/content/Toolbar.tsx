import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  MessageSquarePlus,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import {
  getStatusLabel,
  startAIStream,
  t,
  type ActiveAIStreamHandle,
} from '@/core';
import type { Locale, NoteAnchor, NoteStatus } from '@/types';
import { computeFloatingPosition, type ViewportRect } from './positioning';
import { STATUS_META_LIST } from './statusMeta';

export interface ToolbarProps {
  visible: boolean;
  anchor: NoteAnchor | null;
  pageTitle: string;
  anchorRect: ViewportRect | null;
  isMobile: boolean;
  aiEnabled: boolean;
  locale: Locale;
  onCreateHighlight: (status: NoteStatus, comment?: string) => void;
  onDismiss: () => void;
}

const TOOLBAR_COMPACT_SIZE = { width: 356, height: 48 };
const TOOLBAR_EXPANDED_SIZE = { width: 356, height: 224 };

export function Toolbar({
  visible,
  anchor,
  pageTitle,
  anchorRect,
  isMobile,
  aiEnabled,
  locale,
  onCreateHighlight,
  onDismiss,
}: ToolbarProps) {
  const [panelMode, setPanelMode] = useState<'none' | 'comment' | 'ai'>('none');
  const [selectedStatus, setSelectedStatus] = useState<NoteStatus>('highlight');
  const [comment, setComment] = useState('');

  const [aiText, setAiText] = useState('');
  const [aiStreaming, setAiStreaming] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const streamRef = useRef<ActiveAIStreamHandle | null>(null);

  const stopStream = () => {
    streamRef.current?.cancel();
    streamRef.current = null;
    setAiStreaming(false);
  };

  useEffect(() => {
    if (!visible) {
      stopStream();
      setPanelMode('none');
      setComment('');
      setSelectedStatus('highlight');
      setAiText('');
      setAiError(null);
    }
    return () => {
      streamRef.current?.cancel();
      streamRef.current = null;
    };
  }, [visible, anchor?.quote]);

  if (!visible || !anchorRect || !anchor) {
    return null;
  }

  const handleSaveWithComment = () => {
    onCreateHighlight(selectedStatus, comment.trim());
    setComment('');
    setPanelMode('none');
  };

  const handleQuickExplain = () => {
    stopStream();
    setPanelMode('ai');
    setAiText('');
    setAiError(null);
    setAiStreaming(true);

    streamRef.current = startAIStream(
      {
        task: 'quick_explain',
        quote: anchor.quote,
        context: `${anchor.prefix}${anchor.quote}${anchor.suffix}`,
        pageTitle,
      },
      {
        onDelta: (_delta, accumulated) => {
          setAiText(accumulated);
        },
        onDone: ({ fullText }) => {
          setAiText(fullText);
          setAiStreaming(false);
          streamRef.current = null;
        },
        onError: (err) => {
          setAiError(err);
          setAiStreaming(false);
          streamRef.current = null;
        },
      },
    );
  };

  const handleSaveAiAsComment = () => {
    if (!aiText.trim()) return;
    onCreateHighlight(selectedStatus, aiText.trim());
    stopStream();
    setPanelMode('none');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSaveWithComment();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setPanelMode('none');
    }
  };

  const isExpanded = panelMode !== 'none';
  const desktopPos = !isMobile
    ? computeFloatingPosition(
        anchorRect,
        isExpanded ? TOOLBAR_EXPANDED_SIZE : TOOLBAR_COMPACT_SIZE,
        {
          width: window.innerWidth,
          height: window.innerHeight,
        },
        { preferredPlacement: 'top', gap: 10, margin: 12 },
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
        width: isExpanded ? '356px' : 'auto',
      };

  return (
    <div
      data-wsw-toolbar="true"
      data-wsw-layout={isMobile ? 'mobile' : 'desktop'}
      style={containerStyle}
      className="pointer-events-auto z-30 rounded-xl border border-slate-200/90 bg-white/95 text-slate-900 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-slate-900/95 dark:text-slate-100"
      onMouseDown={(e) => {
        if (!(e.target instanceof HTMLTextAreaElement)) {
          e.preventDefault();
        }
      }}
    >
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-1.5 p-1.5">
        <div className="flex items-center gap-1">
          {STATUS_META_LIST.map((meta) => {
            const isSelected = isExpanded && selectedStatus === meta.value;
            const fullLabel = getStatusLabel(locale, meta.value, false);
            const shortLabel = getStatusLabel(locale, meta.value, true);
            return (
              <button
                key={meta.value}
                type="button"
                title={t(locale, 'toolbar.markAs', { label: fullLabel })}
                aria-label={t(locale, 'toolbar.markAs', { label: fullLabel })}
                onClick={() => {
                  if (isExpanded) {
                    setSelectedStatus(meta.value);
                  } else {
                    onCreateHighlight(meta.value);
                  }
                }}
                className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-medium transition-colors sm:min-h-[32px] sm:min-w-[32px] sm:px-2 ${
                  isSelected
                    ? meta.activeButtonClass
                    : 'border-transparent bg-slate-50 text-slate-800 hover:bg-slate-100 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`}
                  aria-hidden="true"
                />
                <span>{shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 border-l border-slate-200 pl-1.5 dark:border-slate-700">
          <button
            type="button"
            title={t(locale, 'toolbar.note')}
            aria-label={t(locale, 'toolbar.note')}
            onClick={() => {
              stopStream();
              setPanelMode((prev) => (prev === 'comment' ? 'none' : 'comment'));
            }}
            className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors sm:min-h-[32px] sm:min-w-[32px] ${
              panelMode === 'comment'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t(locale, 'toolbar.note')}</span>
          </button>

          {/* 【拦路虎】极速快答 — strictly hidden when AI is disabled */}
          {aiEnabled && (
            <button
              type="button"
              data-wsw-ai-quick-explain="true"
              title={t(locale, 'toolbar.quickExplainTitle')}
              aria-label={t(locale, 'toolbar.quickExplain')}
              onClick={handleQuickExplain}
              className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors sm:min-h-[32px] sm:min-w-[32px] ${
                panelMode === 'ai'
                  ? 'bg-violet-600 text-white dark:bg-violet-500'
                  : 'bg-violet-50 text-violet-700 hover:bg-violet-100 dark:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/25'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t(locale, 'toolbar.quickExplain')}</span>
            </button>
          )}

          {isMobile && (
            <button
              type="button"
              title={t(locale, 'common.close')}
              aria-label={t(locale, 'common.close')}
              onClick={() => {
                stopStream();
                onDismiss();
              }}
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Quick Comment Box */}
      {panelMode === 'comment' && (
        <div className="border-t border-slate-200 p-2.5 dark:border-slate-700">
          <p className="mb-2 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
            “{anchor.quote}”
          </p>
          <textarea
            autoFocus
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t(locale, 'toolbar.notePlaceholder')}
            className="w-full resize-none rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setPanelMode('none')}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {t(locale, 'common.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSaveWithComment}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'toolbar.saveHighlight')}
            </button>
          </div>
        </div>
      )}

      {/* 【拦路虎】Streaming AI Quick Explain Panel */}
      {panelMode === 'ai' && (
        <div className="border-t border-slate-200 p-3 dark:border-slate-700">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-700 dark:text-violet-300">
              {aiStreaming ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {t(locale, 'toolbar.quickExplainHeader')}
            </span>
            <button
              type="button"
              onClick={() => {
                stopStream();
                setPanelMode('none');
              }}
              aria-label={t(locale, 'common.close')}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-slate-50 px-2.5 py-2 text-xs leading-relaxed whitespace-pre-wrap text-slate-800 dark:bg-slate-800/80 dark:text-slate-100">
            {aiError ? (
              <span className="text-red-600 dark:text-red-400">{aiError}</span>
            ) : aiText ? (
              aiText
            ) : (
              <span className="text-slate-400">
                {t(locale, 'toolbar.quickExplainStreaming')}
              </span>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            {aiStreaming ? (
              <button
                type="button"
                onClick={stopStream}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                {t(locale, 'common.stop')}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleQuickExplain}
                className="rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                {t(locale, 'common.retry')}
              </button>
            )}

            <button
              type="button"
              disabled={!aiText.trim()}
              onClick={handleSaveAiAsComment}
              className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-violet-500 dark:hover:bg-violet-400"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {t(locale, 'toolbar.saveAsComment')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
