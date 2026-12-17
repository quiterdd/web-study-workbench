import React, { useEffect, useState } from 'react';
import { Check, MessageSquarePlus, X } from 'lucide-react';
import type { NoteStatus } from '@/types';
import { computeFloatingPosition, type ViewportRect } from './positioning';
import { STATUS_META_LIST } from './statusMeta';

export interface ToolbarProps {
  visible: boolean;
  quotePreview: string;
  anchorRect: ViewportRect | null;
  isMobile: boolean;
  onCreateHighlight: (status: NoteStatus, comment?: string) => void;
  onDismiss: () => void;
}

const TOOLBAR_COMPACT_SIZE = { width: 312, height: 48 };
const TOOLBAR_EXPANDED_SIZE = { width: 328, height: 196 };

export function Toolbar({
  visible,
  quotePreview,
  anchorRect,
  isMobile,
  onCreateHighlight,
  onDismiss,
}: ToolbarProps) {
  const [commentMode, setCommentMode] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<NoteStatus>('highlight');
  const [comment, setComment] = useState('');

  useEffect(() => {
    if (!visible) {
      setCommentMode(false);
      setComment('');
      setSelectedStatus('highlight');
    }
  }, [visible, quotePreview]);

  if (!visible || !anchorRect) {
    return null;
  }

  const handleSaveWithComment = () => {
    onCreateHighlight(selectedStatus, comment.trim());
    setComment('');
    setCommentMode(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      handleSaveWithComment();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setCommentMode(false);
    }
  };

  const desktopPos = !isMobile
    ? computeFloatingPosition(
        anchorRect,
        commentMode ? TOOLBAR_EXPANDED_SIZE : TOOLBAR_COMPACT_SIZE,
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
        width: commentMode ? '328px' : 'auto',
      };

  return (
    <div
      data-wsw-toolbar="true"
      data-wsw-layout={isMobile ? 'mobile' : 'desktop'}
      style={containerStyle}
      className="pointer-events-auto z-30 rounded-xl border border-slate-200/90 bg-white/95 text-slate-900 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-slate-900/95 dark:text-slate-100"
      onMouseDown={(e) => {
        // Prevent clearing the webpage text selection when clicking toolbar buttons
        if (!(e.target instanceof HTMLTextAreaElement)) {
          e.preventDefault();
        }
      }}
    >
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-1.5 p-1.5">
        <div className="flex items-center gap-1">
          {STATUS_META_LIST.map((meta) => {
            const isSelected = commentMode && selectedStatus === meta.value;
            return (
              <button
                key={meta.value}
                type="button"
                title={`标记为「${meta.label}」`}
                aria-label={`标记为${meta.label}`}
                onClick={() => {
                  if (commentMode) {
                    setSelectedStatus(meta.value);
                  } else {
                    onCreateHighlight(meta.value);
                  }
                }}
                className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors sm:min-h-[32px] sm:min-w-[32px] sm:px-2 ${
                  isSelected
                    ? meta.activeButtonClass
                    : 'border-transparent bg-slate-50 text-slate-800 hover:bg-slate-100 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`}
                  aria-hidden="true"
                />
                <span>{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 border-l border-slate-200 pl-1.5 dark:border-slate-700">
          <button
            type="button"
            title="写批注"
            aria-label="快速写批注"
            onClick={() => setCommentMode((prev) => !prev)}
            className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium transition-colors sm:min-h-[32px] sm:min-w-[32px] ${
              commentMode
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">批注</span>
          </button>

          {isMobile && (
            <button
              type="button"
              title="关闭"
              aria-label="关闭工具栏"
              onClick={onDismiss}
              className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Quick Comment Box */}
      {commentMode && (
        <div className="border-t border-slate-200 p-2.5 dark:border-slate-700">
          <p className="mb-2 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
            “{quotePreview}”
          </p>
          <textarea
            autoFocus
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入你的批注、疑问或思考… (Ctrl+Enter 保存)"
            className="w-full resize-none rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-slate-400"
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setCommentMode(false)}
              className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSaveWithComment}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              保存高亮
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
