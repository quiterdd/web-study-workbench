import { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import {
  DEFAULT_LOCALE,
  STUDY_NOTE_ID_ATTR,
  applyHighlightToRange,
  clearAllHighlights,
  createDynamicPageWatcher,
  extractAnchorFromSelection,
  normalizeUrl,
  noteStorage,
  removeHighlight,
  restoreAllHighlights,
  restoreHighlight,
  toggleLocaleValue,
  updateHighlightStatus,
} from '@/core';
import {
  STORAGE_KEYS,
  type AnkiCard,
  type BackgroundResponse,
  type ContentScriptRequest,
  type Locale,
  type NoteAnchor,
  type NoteStatus,
  type PageStateData,
  type StudyNote,
  type ThemePreference,
  type UserSettings,
} from '@/types';
import { Drawer } from './Drawer';
import { NotePopover } from './NotePopover';
import { isCompactTouchViewport, type ViewportRect } from './positioning';
import { Toolbar } from './Toolbar';

interface PendingSelection {
  anchor: NoteAnchor;
  range: Range;
  rect: ViewportRect;
}

interface ActivePopoverState {
  noteId: string;
  rect: ViewportRect;
}

export interface ContentAppProps {
  shadowHost?: HTMLElement;
}

function toViewportRect(domRect: DOMRect): ViewportRect {
  return {
    top: domRect.top,
    left: domRect.left,
    bottom: domRect.bottom,
    right: domRect.right,
    width: domRect.width,
    height: domRect.height,
  };
}

function resolveEffectiveTheme(preference: ThemePreference): 'light' | 'dark' {
  if (preference === 'light' || preference === 'dark') {
    return preference;
  }
  if (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function detectIsMobile(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return isCompactTouchViewport(window.innerWidth, coarse);
}

function computeStatusCounts(notes: StudyNote[]): Record<NoteStatus, number> {
  const counts: Record<NoteStatus, number> = {
    highlight: 0,
    question: 0,
    deep_dive: 0,
    resolved: 0,
  };
  for (const note of notes) {
    counts[note.status] += 1;
  }
  return counts;
}

function flashNoteMarks(noteId: string): boolean {
  const allMarks = Array.from(
    document.querySelectorAll<HTMLElement>(`mark[${STUDY_NOTE_ID_ATTR}]`),
  ).filter((el) => el.getAttribute(STUDY_NOTE_ID_ATTR) === noteId);

  if (allMarks.length === 0) return false;

  const first = allMarks[0];
  first?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  for (const mark of allMarks) {
    if (typeof mark.animate === 'function') {
      mark.animate(
        [
          { boxShadow: '0 0 0 0 rgba(245, 158, 11, 0)', filter: 'brightness(1)' },
          {
            boxShadow: '0 0 0 4px rgba(245, 158, 11, 0.75)',
            filter: 'brightness(1.18)',
          },
          { boxShadow: '0 0 0 0 rgba(245, 158, 11, 0)', filter: 'brightness(1)' },
          {
            boxShadow: '0 0 0 4px rgba(245, 158, 11, 0.75)',
            filter: 'brightness(1.18)',
          },
          { boxShadow: '0 0 0 0 rgba(245, 158, 11, 0)', filter: 'brightness(1)' },
        ],
        { duration: 1100, easing: 'ease-in-out' },
      );
    } else {
      const prevShadow = mark.style.boxShadow;
      mark.style.boxShadow = '0 0 0 3px rgba(245, 158, 11, 0.75)';
      setTimeout(() => {
        mark.style.boxShadow = prevShadow;
      }, 900);
    }
  }

  return true;
}

export function ContentApp({ shadowHost }: ContentAppProps) {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [orphanedIds, setOrphanedIds] = useState<Set<string>>(() => new Set());
  const [highlightsVisible, setHighlightsVisible] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingSelection, setPendingSelection] = useState<PendingSelection | null>(null);
  const [activePopover, setActivePopover] = useState<ActivePopoverState | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(detectIsMobile);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [themePref, setThemePref] = useState<ThemePreference>('system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    resolveEffectiveTheme('system'),
  );

  const notesRef = useRef<StudyNote[]>(notes);
  notesRef.current = notes;

  const orphanedIdsRef = useRef<Set<string>>(orphanedIds);
  orphanedIdsRef.current = orphanedIds;

  const highlightsVisibleRef = useRef<boolean>(highlightsVisible);
  highlightsVisibleRef.current = highlightsVisible;

  const drawerOpenRef = useRef<boolean>(drawerOpen);
  drawerOpenRef.current = drawerOpen;

  const isMobileRef = useRef<boolean>(isMobile);
  isMobileRef.current = isMobile;

  // Sync Shadow DOM host theme attribute
  useEffect(() => {
    const next = resolveEffectiveTheme(themePref);
    setResolvedTheme(next);
    shadowHost?.setAttribute('data-wsw-theme', next);
  }, [themePref, shadowHost]);

  // Listen to OS color-scheme changes when preference is 'system'
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (themePref === 'system') {
        const next = resolveEffectiveTheme('system');
        setResolvedTheme(next);
        shadowHost?.setAttribute('data-wsw-theme', next);
      }
    };
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [themePref, shadowHost]);

  // Load saved locale, theme & AI enabled preference, and stay in sync when changed in Options/Popup
  useEffect(() => {
    let active = true;
    void noteStorage.getSettings().then((settings) => {
      if (active) {
        setLocale(settings.locale);
        setThemePref(settings.theme);
        setAiEnabled(settings.ai.enabled);
      }
    });

    const handleStorageChange = (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string,
    ) => {
      if (areaName !== 'local') return;
      const settingsChange = changes[STORAGE_KEYS.settings];
      if (settingsChange?.newValue && typeof settingsChange.newValue === 'object') {
        const next = settingsChange.newValue as Partial<UserSettings>;
        if (next.locale === 'en' || next.locale === 'zh-CN') {
          setLocale(next.locale);
        }
        if (next.theme) setThemePref(next.theme);
        if (typeof next.ai?.enabled === 'boolean') {
          setAiEnabled(next.ai.enabled);
        }
      }
    };

    browser.storage.onChanged.addListener(handleStorageChange);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(handleStorageChange);
    };
  }, []);

  // Responsive viewport / touch pointer detection
  useEffect(() => {
    const updateViewportMode = () => {
      setIsMobile(detectIsMobile());
    };
    window.addEventListener('resize', updateViewportMode);
    const pointerMq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    pointerMq?.addEventListener?.('change', updateViewportMode);
    return () => {
      window.removeEventListener('resize', updateViewportMode);
      pointerMq?.removeEventListener?.('change', updateViewportMode);
    };
  }, []);

  const loadAndRestoreForUrl = useCallback(
    async (rawUrl: string, shouldRenderHighlights: boolean) => {
      clearAllHighlights(document.body);
      const loaded = await noteStorage.getNotesByUrl(rawUrl);
      setNotes(loaded);
      setActivePopover(null);
      setPendingSelection(null);

      if (!shouldRenderHighlights) {
        setOrphanedIds(new Set());
        return;
      }

      const { orphanedIds: orphaned } = restoreAllHighlights(loaded, document.body);
      setOrphanedIds(new Set(orphaned));
    },
    [],
  );

  // Initial load + SPA route & MutationObserver dynamic watcher
  useEffect(() => {
    void loadAndRestoreForUrl(window.location.href, highlightsVisibleRef.current);

    const watcher = createDynamicPageWatcher({
      root: document.body,
      debounceMs: 250,
      onUrlChange: (newUrl) => {
        void loadAndRestoreForUrl(newUrl, highlightsVisibleRef.current);
      },
      onDomMutate: () => {
        if (!highlightsVisibleRef.current) return;
        const currentOrphans = orphanedIdsRef.current;
        if (currentOrphans.size === 0) return;

        const orphanNotes = notesRef.current.filter((n) => currentOrphans.has(n.id));
        if (orphanNotes.length === 0) return;

        const { restoredIds } = restoreAllHighlights(orphanNotes, document.body);
        if (restoredIds.length > 0) {
          setOrphanedIds((prev) => {
            const next = new Set(prev);
            for (const id of restoredIds) next.delete(id);
            return next;
          });
        }
      },
    });

    return () => {
      watcher.dispose();
    };
  }, [loadAndRestoreForUrl]);

  // Selection detection: Desktop mouseup + Mobile debounced selectionchange (300ms)
  useEffect(() => {
    let selectionTimer: ReturnType<typeof setTimeout> | null = null;
    let mouseupTimer: ReturnType<typeof setTimeout> | null = null;

    const isEventInsideShadowHost = (event: Event): boolean => {
      if (!shadowHost) return false;
      const path = event.composedPath?.() ?? [];
      return path.includes(shadowHost);
    };

    const captureSelection = () => {
      const selection = window.getSelection();
      if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
        setPendingSelection(null);
        return;
      }

      // Never trigger toolbar for text selected inside our own Shadow DOM UI
      if (
        shadowHost &&
        selection.anchorNode &&
        (shadowHost.contains(selection.anchorNode) ||
          shadowHost.shadowRoot?.contains(selection.anchorNode))
      ) {
        return;
      }

      const range = selection.getRangeAt(0);
      const anchor = extractAnchorFromSelection(selection, document.body);
      if (!anchor) {
        setPendingSelection(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setPendingSelection(null);
        return;
      }

      setActivePopover(null);
      setPendingSelection({
        anchor,
        range: range.cloneRange(),
        rect: toViewportRect(rect),
      });
    };

    const handleMouseUp = (event: MouseEvent) => {
      if (isMobileRef.current) return;
      if (isEventInsideShadowHost(event)) return;

      if (mouseupTimer !== null) clearTimeout(mouseupTimer);
      mouseupTimer = setTimeout(() => {
        mouseupTimer = null;
        captureSelection();
      }, 15);
    };

    const handleSelectionChange = () => {
      if (selectionTimer !== null) {
        clearTimeout(selectionTimer);
      }

      const delay = isMobileRef.current ? 300 : 120;
      selectionTimer = setTimeout(() => {
        selectionTimer = null;
        const selection = window.getSelection();
        if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
          // Keep toolbar open if user is actively typing inside our shadow host comment box
          const activeEl = document.activeElement;
          if (shadowHost && activeEl === shadowHost) {
            return;
          }
          setPendingSelection(null);
          return;
        }
        if (isMobileRef.current) {
          captureSelection();
        }
      }, delay);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPendingSelection(null);
        setActivePopover(null);
      }
    };

    document.addEventListener('mouseup', handleMouseUp);
    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      if (selectionTimer !== null) clearTimeout(selectionTimer);
      if (mouseupTimer !== null) clearTimeout(mouseupTimer);
      document.removeEventListener('mouseup', handleMouseUp);
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [shadowHost]);

  // Click on existing highlight <mark> to open NotePopover
  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      const path = event.composedPath?.() ?? [];
      if (shadowHost && path.includes(shadowHost)) {
        return;
      }

      const target = event.target as Element | null;
      const mark = target?.closest?.<HTMLElement>(`mark[${STUDY_NOTE_ID_ATTR}]`);

      if (mark) {
        // If user just finished dragging a selection, don't open popover
        const selection = window.getSelection();
        if (selection && !selection.isCollapsed && selection.toString().trim().length > 0) {
          return;
        }

        const noteId = mark.getAttribute(STUDY_NOTE_ID_ATTR);
        if (noteId && notesRef.current.some((n) => n.id === noteId)) {
          setPendingSelection(null);
          setActivePopover({
            noteId,
            rect: toViewportRect(mark.getBoundingClientRect()),
          });
          return;
        }
      }

      setActivePopover(null);
    };

    document.addEventListener('click', handleDocumentClick);
    return () => document.removeEventListener('click', handleDocumentClick);
  }, [shadowHost]);

  // Listen to Popup <-> Content Script messages
  useEffect(() => {
    const handleMessage = (
      message: ContentScriptRequest,
      _sender: unknown,
      sendResponse: (response: BackgroundResponse<PageStateData>) => void,
    ) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      const buildPageState = (
        visible: boolean,
        isDrawerOpen: boolean,
      ): PageStateData => ({
        url: normalizeUrl(window.location.href),
        pageTitle: document.title,
        totalActive: notesRef.current.length,
        countsByStatus: computeStatusCounts(notesRef.current),
        highlightsVisible: visible,
        drawerOpen: isDrawerOpen,
      });

      if (message.type === 'GET_PAGE_STATE') {
        sendResponse({
          ok: true,
          data: buildPageState(highlightsVisibleRef.current, drawerOpenRef.current),
        });
        return true;
      }

      if (message.type === 'SET_HIGHLIGHTS_VISIBLE') {
        const nextVisible = Boolean(message.visible);
        setHighlightsVisible(nextVisible);
        highlightsVisibleRef.current = nextVisible;
        if (nextVisible) {
          const { orphanedIds: orphaned } = restoreAllHighlights(
            notesRef.current,
            document.body,
          );
          setOrphanedIds(new Set(orphaned));
        } else {
          clearAllHighlights(document.body);
          setActivePopover(null);
        }
        sendResponse({
          ok: true,
          data: buildPageState(nextVisible, drawerOpenRef.current),
        });
        return true;
      }

      if (message.type === 'TOGGLE_DRAWER') {
        const nextOpen =
          typeof message.open === 'boolean' ? message.open : !drawerOpenRef.current;
        setDrawerOpen(nextOpen);
        drawerOpenRef.current = nextOpen;
        sendResponse({
          ok: true,
          data: buildPageState(highlightsVisibleRef.current, nextOpen),
        });
        return true;
      }

      return false;
    };

    browser.runtime.onMessage.addListener(handleMessage);
    return () => browser.runtime.onMessage.removeListener(handleMessage);
  }, []);

  // Handlers
  const handleCreateHighlight = useCallback(
    async (status: NoteStatus, comment = '') => {
      if (!pendingSelection) return;

      const { anchor, range } = pendingSelection;
      const created = await noteStorage.createNote({
        url: window.location.href,
        pageTitle: document.title,
        anchor,
        status,
        comment,
      });

      let marks: HTMLElement[] = [];
      if (highlightsVisibleRef.current) {
        marks = applyHighlightToRange(range, created.id, created.status, document.body);
        if (marks.length === 0) {
          marks = restoreHighlight(created, document.body);
        }
      }

      setNotes((prev) => [...prev, created]);
      if (highlightsVisibleRef.current && marks.length === 0) {
        setOrphanedIds((prev) => new Set(prev).add(created.id));
      }

      setPendingSelection(null);
      window.getSelection()?.removeAllRanges();
    },
    [pendingSelection],
  );

  const handleUpdateNote = useCallback(
    async (
      noteId: string,
      patch: {
        status?: NoteStatus;
        comment?: string;
        tags?: string[];
        ankiCard?: AnkiCard | null;
      },
    ) => {
      const updated = await noteStorage.updateNote(noteId, patch);
      if (!updated) return;

      if (patch.status && highlightsVisibleRef.current) {
        updateHighlightStatus(noteId, patch.status, document.body);
      }

      setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
    },
    [],
  );

  const handleDeleteNote = useCallback(async (noteId: string) => {
    await noteStorage.softDeleteNote(noteId);
    removeHighlight(noteId, document.body);
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    setOrphanedIds((prev) => {
      if (!prev.has(noteId)) return prev;
      const next = new Set(prev);
      next.delete(noteId);
      return next;
    });
    setActivePopover((prev) => (prev?.noteId === noteId ? null : prev));
  }, []);

  const handleLocateNote = useCallback(
    (note: StudyNote) => {
      if (!highlightsVisibleRef.current) {
        setHighlightsVisible(true);
        highlightsVisibleRef.current = true;
        const { orphanedIds: orphaned } = restoreAllHighlights(
          notesRef.current,
          document.body,
        );
        setOrphanedIds(new Set(orphaned));
      }

      let found = flashNoteMarks(note.id);
      if (!found) {
        const restored = restoreHighlight(note, document.body);
        if (restored.length > 0) {
          setOrphanedIds((prev) => {
            const next = new Set(prev);
            next.delete(note.id);
            return next;
          });
          found = flashNoteMarks(note.id);
        }
      }

      if (found && isMobileRef.current) {
        setDrawerOpen(false);
      }
    },
    [],
  );

  const handleToggleTheme = useCallback(() => {
    const next: ThemePreference = resolvedTheme === 'dark' ? 'light' : 'dark';
    setThemePref(next);
    void noteStorage.saveSettings({ theme: next });
  }, [resolvedTheme]);

  const handleToggleLocale = useCallback(() => {
    const next = toggleLocaleValue(locale);
    setLocale(next);
    void noteStorage.saveSettings({ locale: next });
  }, [locale]);

  const activePopoverNote = activePopover
    ? (notes.find((n) => n.id === activePopover.noteId) ?? null)
    : null;

  return (
    <div
      data-wsw-root="true"
      data-wsw-theme={resolvedTheme}
      className="pointer-events-none fixed inset-0 z-[2147483647] font-sans antialiased"
    >
      <Toolbar
        visible={Boolean(pendingSelection)}
        anchor={pendingSelection?.anchor ?? null}
        pageTitle={document.title}
        anchorRect={pendingSelection?.rect ?? null}
        isMobile={isMobile}
        aiEnabled={aiEnabled}
        locale={locale}
        onCreateHighlight={(status, comment) => {
          void handleCreateHighlight(status, comment);
        }}
        onDismiss={() => setPendingSelection(null)}
      />

      <NotePopover
        note={activePopoverNote}
        anchorRect={activePopover?.rect ?? null}
        isMobile={isMobile}
        aiEnabled={aiEnabled}
        locale={locale}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onClose={() => setActivePopover(null)}
      />

      <Drawer
        open={drawerOpen}
        isMobile={isMobile}
        resolvedTheme={resolvedTheme}
        aiEnabled={aiEnabled}
        locale={locale}
        pageTitle={document.title}
        notes={notes}
        orphanedIds={orphanedIds}
        onToggleOpen={setDrawerOpen}
        onToggleTheme={handleToggleTheme}
        onToggleLocale={handleToggleLocale}
        onLocateNote={handleLocateNote}
        onUpdateStatus={(noteId, status) => {
          void handleUpdateNote(noteId, { status });
        }}
        onSaveAnkiCard={(noteId, card) => {
          void handleUpdateNote(noteId, { ankiCard: card });
        }}
        onDeleteNote={(noteId) => {
          void handleDeleteNote(noteId);
        }}
      />
    </div>
  );
}
