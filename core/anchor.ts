import type { NoteAnchor, NoteStatus, StudyNote } from '@/types';
import { normalizeUrl } from './url';

export const STUDY_NOTE_ID_ATTR = 'data-study-note-id';
export const STUDY_NOTE_STATUS_ATTR = 'data-study-note-status';
export const CONTEXT_WINDOW_LENGTH = 32;

const IGNORED_TAG_NAMES = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'IFRAME',
  'OBJECT',
  'WEB-STUDY-WORKBENCH-UI',
]);

const STRUCTURAL_WHITESPACE_CONTAINERS = new Set([
  'HTML',
  'BODY',
  'MAIN',
  'ARTICLE',
  'SECTION',
  'NAV',
  'ASIDE',
  'HEADER',
  'FOOTER',
  'DIV',
  'UL',
  'OL',
  'DL',
  'TABLE',
  'THEAD',
  'TBODY',
  'TFOOT',
  'TR',
]);

export interface HighlightStyleTokens {
  backgroundColor: string;
  borderBottom: string;
}

export const STATUS_HIGHLIGHT_STYLES: Readonly<Record<NoteStatus, HighlightStyleTokens>> = {
  highlight: {
    backgroundColor: 'rgba(250, 204, 21, 0.35)',
    borderBottom: '2px solid rgba(217, 119, 6, 0.78)',
  },
  question: {
    backgroundColor: 'rgba(251, 146, 60, 0.35)',
    borderBottom: '2px solid rgba(234, 88, 12, 0.78)',
  },
  deep_dive: {
    backgroundColor: 'rgba(96, 165, 250, 0.32)',
    borderBottom: '2px solid rgba(37, 99, 235, 0.78)',
  },
  resolved: {
    backgroundColor: 'rgba(52, 211, 153, 0.30)',
    borderBottom: '2px solid rgba(5, 150, 105, 0.78)',
  },
};

interface TextSegment {
  node: Text;
  start: number;
  end: number;
  text: string;
}

interface TextIndex {
  segments: TextSegment[];
  fullText: string;
}

interface TextSlice {
  node: Text;
  start: number;
  end: number;
  globalStart: number;
  globalEnd: number;
}

function getOwnerDocument(root?: Node): Document {
  if (!root) return document;
  return root.nodeType === Node.DOCUMENT_NODE
    ? (root as Document)
    : (root.ownerDocument ?? document);
}

function getDefaultRoot(root?: Node): Node {
  if (root) return root;
  return document.body ?? document.documentElement;
}

function isInsideIgnoredElement(node: Node, root: Node): boolean {
  let current: Node | null =
    node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;

  while (current && current !== root) {
    if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as Element;
      if (
        IGNORED_TAG_NAMES.has(el.tagName.toUpperCase()) ||
        el.hasAttribute('data-wsw-ignore') ||
        el.hasAttribute('data-wsw-root')
      ) {
        return true;
      }
    }
    current = current.parentNode;
  }
  return false;
}

/**
 * Builds a flat character-offset index of all eligible Text nodes under `root`.
 */
function buildTextIndex(root: Node): TextIndex {
  const doc = getOwnerDocument(root);
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const segments: TextSegment[] = [];
  const chunks: string[] = [];
  let cursor = 0;

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const value = textNode.data;
    if (value.length > 0 && !isInsideIgnoredElement(textNode, root)) {
      const start = cursor;
      const end = cursor + value.length;
      segments.push({ node: textNode, start, end, text: value });
      chunks.push(value);
      cursor = end;
    }
    current = walker.nextNode();
  }

  return {
    segments,
    fullText: chunks.join(''),
  };
}

/**
 * Computes all Text node slices intersecting a DOM Range without mutating the DOM.
 * Works accurately for both Text and Element range endpoints across nested tags.
 */
function collectRangeSlices(range: Range, root: Node, index?: TextIndex): TextSlice[] {
  if (range.collapsed) return [];
  const doc = getOwnerDocument(root);
  const textIndex = index ?? buildTextIndex(root);
  const slices: TextSlice[] = [];
  const nodeRange = doc.createRange();

  for (const segment of textIndex.segments) {
    const { node } = segment;
    nodeRange.selectNodeContents(node);

    // Selection ends at or before this text node starts
    if (range.compareBoundaryPoints(Range.START_TO_END, nodeRange) <= 0) {
      break;
    }
    // Selection starts at or after this text node ends
    if (range.compareBoundaryPoints(Range.END_TO_START, nodeRange) >= 0) {
      continue;
    }

    const localStart = node === range.startContainer ? range.startOffset : 0;
    const localEnd = node === range.endContainer ? range.endOffset : node.length;

    if (localEnd > localStart) {
      slices.push({
        node,
        start: localStart,
        end: localEnd,
        globalStart: segment.start + localStart,
        globalEnd: segment.start + localEnd,
      });
    }
  }

  nodeRange.detach?.();
  return slices;
}

/**
 * Extracts a context-rich `NoteAnchor` (exact quote + 32-char prefix/suffix + startOffset)
 * from a DOM `Range`. Returns `null` for empty, collapsed, or whitespace-only selections.
 */
export function extractAnchorFromRange(
  range: Range | null | undefined,
  root?: Node,
): NoteAnchor | null {
  if (!range || range.collapsed) return null;

  const container = getDefaultRoot(root);
  const index = buildTextIndex(container);
  const slices = collectRangeSlices(range, container, index);
  if (slices.length === 0) return null;

  const quote = slices
    .map((slice) => slice.node.data.slice(slice.start, slice.end))
    .join('');

  if (quote.trim().length === 0) {
    return null;
  }

  const first = slices[0];
  const last = slices[slices.length - 1];
  if (!first || !last) return null;

  const startOffset = first.globalStart;
  const endOffset = last.globalEnd;

  const prefix = index.fullText.slice(
    Math.max(0, startOffset - CONTEXT_WINDOW_LENGTH),
    startOffset,
  );
  const suffix = index.fullText.slice(
    endOffset,
    Math.min(index.fullText.length, endOffset + CONTEXT_WINDOW_LENGTH),
  );

  return {
    quote,
    prefix,
    suffix,
    startOffset,
  };
}

/**
 * Convenience helper to extract an anchor from the current `Selection`.
 */
export function extractAnchorFromSelection(
  selection: Selection | null | undefined,
  root?: Node,
): NoteAnchor | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }
  return extractAnchorFromRange(selection.getRangeAt(0), root);
}

/**
 * Applies subtle non-invasive status styles to a `<mark>` highlight segment.
 */
export function applyMarkStyles(mark: HTMLElement, status: NoteStatus): void {
  const tokens = STATUS_HIGHLIGHT_STYLES[status];
  mark.setAttribute(STUDY_NOTE_STATUS_ATTR, status);
  mark.style.backgroundColor = tokens.backgroundColor;
  mark.style.borderBottom = tokens.borderBottom;
  mark.style.color = 'inherit';
  mark.style.padding = '0';
  mark.style.borderRadius = '2px';
  mark.style.cursor = 'pointer';
}

function isSkippableStructuralWhitespace(slice: TextSlice): boolean {
  const text = slice.node.data.slice(slice.start, slice.end);
  if (text.trim().length > 0) return false;
  const parentTag = slice.node.parentElement?.tagName.toUpperCase();
  return Boolean(parentTag && STRUCTURAL_WHITESPACE_CONTAINERS.has(parentTag));
}

function isAlreadyWrappedByNote(textNode: Text, noteId: string): boolean {
  let current: Node | null = textNode.parentNode;
  while (current && current.nodeType === Node.ELEMENT_NODE) {
    const el = current as Element;
    if (
      el.tagName.toUpperCase() === 'MARK' &&
      el.getAttribute(STUDY_NOTE_ID_ATTR) === noteId
    ) {
      return true;
    }
    current = current.parentNode;
  }
  return false;
}

/**
 * Safely wraps a DOM `Range` (including selections spanning multiple nested elements
 * such as `<code>`, `<strong>`, `<a>`, `<p>`) by splitting individual TextNodes
 * and wrapping each fragment in `<mark data-study-note-id="..." data-study-note-status="...">`.
 * Never alters host element hierarchy or breaks click handlers on ancestors.
 */
const activeWatchers = new Set<MutationObserver>();

function drainActiveObserverRecords(): void {
  for (const observer of activeWatchers) {
    observer.takeRecords();
  }
}

export function applyHighlightToRange(
  range: Range | null | undefined,
  noteId: string,
  status: NoteStatus = 'highlight',
  root?: Node,
): HTMLElement[] {
  if (!range || range.collapsed || !noteId) return [];

  const container = getDefaultRoot(root);
  const slices = collectRangeSlices(range, container);
  if (slices.length === 0) return [];

  const hasNonWhitespace = slices.some(
    (slice) => slice.node.data.slice(slice.start, slice.end).trim().length > 0,
  );
  if (!hasNonWhitespace) return [];

  const doc = getOwnerDocument(container);
  const createdMarks: HTMLElement[] = [];

  for (const slice of slices) {
    if (isSkippableStructuralWhitespace(slice)) continue;
    if (isAlreadyWrappedByNote(slice.node, noteId)) continue;
    if (!slice.node.parentNode) continue;

    let targetNode = slice.node;
    if (slice.end < targetNode.length) {
      targetNode.splitText(slice.end);
    }
    if (slice.start > 0) {
      targetNode = targetNode.splitText(slice.start);
    }

    const mark = doc.createElement('mark');
    mark.setAttribute(STUDY_NOTE_ID_ATTR, noteId);
    applyMarkStyles(mark, status);

    const parent = targetNode.parentNode;
    if (!parent) continue;
    parent.insertBefore(mark, targetNode);
    mark.appendChild(targetNode);
    createdMarks.push(mark);
  }

  drainActiveObserverRecords();
  return createdMarks;
}

function queryHighlightMarks(noteId: string, root?: Node): HTMLElement[] {
  const container = getDefaultRoot(root);
  if (
    container.nodeType !== Node.ELEMENT_NODE &&
    container.nodeType !== Node.DOCUMENT_NODE &&
    container.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
  ) {
    return [];
  }

  const allMarks = (container as ParentNode).querySelectorAll<HTMLElement>(
    `mark[${STUDY_NOTE_ID_ATTR}]`,
  );
  const matched: HTMLElement[] = [];
  for (const mark of allMarks) {
    if (mark.getAttribute(STUDY_NOTE_ID_ATTR) === noteId) {
      matched.push(mark);
    }
  }
  return matched;
}

/**
 * Updates the status styling of an existing rendered highlight in place.
 */
export function updateHighlightStatus(
  noteId: string,
  status: NoteStatus,
  root?: Node,
): number {
  const marks = queryHighlightMarks(noteId, root);
  for (const mark of marks) {
    applyMarkStyles(mark, status);
  }
  return marks.length;
}

/**
 * Safely unwraps all `<mark data-study-note-id="...">` segments for a note,
 * restores child text nodes directly into their original parents, and calls `normalize()`
 * so adjacent text nodes merge back cleanly to the original DOM state.
 */
export function removeHighlight(noteId: string, root?: Node): number {
  const marks = queryHighlightMarks(noteId, root);
  if (marks.length === 0) return 0;

  const affectedParents = new Set<Node>();
  for (const mark of marks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    affectedParents.add(parent);
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  }

  for (const parent of affectedParents) {
    parent.normalize();
  }

  drainActiveObserverRecords();
  return marks.length;
}

/**
 * Removes all highlights rendered by this extension under `root`.
 */
export function clearAllHighlights(root?: Node): number {
  const container = getDefaultRoot(root);
  if (
    container.nodeType !== Node.ELEMENT_NODE &&
    container.nodeType !== Node.DOCUMENT_NODE &&
    container.nodeType !== Node.DOCUMENT_FRAGMENT_NODE
  ) {
    return 0;
  }

  const allMarks = Array.from(
    (container as ParentNode).querySelectorAll<HTMLElement>(
      `mark[${STUDY_NOTE_ID_ATTR}]`,
    ),
  );
  if (allMarks.length === 0) return 0;

  const affectedParents = new Set<Node>();
  for (const mark of allMarks) {
    const parent = mark.parentNode;
    if (!parent) continue;
    affectedParents.add(parent);
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  }

  for (const parent of affectedParents) {
    parent.normalize();
  }

  drainActiveObserverRecords();
  return allMarks.length;
}

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function buildWhitespaceNormalizedMap(fullText: string): {
  normalized: string;
  startMap: number[];
  endMap: number[];
} {
  let normalized = '';
  const startMap: number[] = [];
  const endMap: number[] = [];
  let i = 0;

  while (i < fullText.length) {
    const ch = fullText[i] ?? '';
    if (/\s/.test(ch)) {
      const wsStart = i;
      while (i < fullText.length && /\s/.test(fullText[i] ?? '')) {
        i += 1;
      }
      if (normalized.length > 0) {
        normalized += ' ';
        startMap.push(wsStart);
        endMap.push(i);
      }
    } else {
      normalized += ch;
      startMap.push(i);
      endMap.push(i + 1);
      i += 1;
    }
  }

  // Strip trailing space if any
  if (normalized.endsWith(' ')) {
    normalized = normalized.slice(0, -1);
    startMap.pop();
    endMap.pop();
  }

  return { normalized, startMap, endMap };
}

function computeBigramSimilarity(a: string, b: string): number {
  const s1 = normalizeWhitespace(a);
  const s2 = normalizeWhitespace(b);
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) {
    return s1.includes(s2) || s2.includes(s1) ? 0.5 : 0;
  }

  const bigrams = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      intersection += 1;
      bigrams.set(bg, count - 1);
    }
  }

  return (2 * intersection) / (s1.length - 1 + (s2.length - 1));
}

function computePrefixScore(expectedPrefix: string, actualPrefix: string): number {
  const exp = normalizeWhitespace(expectedPrefix);
  const act = normalizeWhitespace(actualPrefix);
  if (!exp) return 0;
  if (!act) return 0;
  if (act.endsWith(exp) || exp.endsWith(act)) {
    const overlap = Math.min(exp.length, act.length);
    return overlap / Math.max(exp.length, 1);
  }

  // Right-aligned edge comparison (chars closest to the quote matter most)
  let edgeMatches = 0;
  const maxLen = Math.min(exp.length, act.length);
  for (let i = 1; i <= maxLen; i++) {
    if (exp[exp.length - i] === act[act.length - i]) {
      edgeMatches += 1;
    } else {
      break;
    }
  }
  const edgeRatio = edgeMatches / exp.length;
  const bigramScore = computeBigramSimilarity(exp, act.slice(-exp.length));
  return 0.5 * edgeRatio + 0.5 * bigramScore;
}

function computeSuffixScore(expectedSuffix: string, actualSuffix: string): number {
  const exp = normalizeWhitespace(expectedSuffix);
  const act = normalizeWhitespace(actualSuffix);
  if (!exp) return 0;
  if (!act) return 0;
  if (act.startsWith(exp) || exp.startsWith(act)) {
    const overlap = Math.min(exp.length, act.length);
    return overlap / Math.max(exp.length, 1);
  }

  // Left-aligned edge comparison (chars immediately following the quote)
  let edgeMatches = 0;
  const maxLen = Math.min(exp.length, act.length);
  for (let i = 0; i < maxLen; i++) {
    if (exp[i] === act[i]) {
      edgeMatches += 1;
    } else {
      break;
    }
  }
  const edgeRatio = edgeMatches / exp.length;
  const bigramScore = computeBigramSimilarity(exp, act.slice(0, exp.length));
  return 0.5 * edgeRatio + 0.5 * bigramScore;
}

interface CandidateMatch {
  start: number;
  end: number;
  score: number;
}

function scoreCandidate(
  fullText: string,
  start: number,
  end: number,
  anchor: NoteAnchor,
): number {
  const prefixWindow = Math.max(anchor.prefix.length + 8, CONTEXT_WINDOW_LENGTH);
  const suffixWindow = Math.max(anchor.suffix.length + 8, CONTEXT_WINDOW_LENGTH);

  const actualPrefix = fullText.slice(Math.max(0, start - prefixWindow), start);
  const actualSuffix = fullText.slice(end, Math.min(fullText.length, end + suffixWindow));

  const hasPrefix = normalizeWhitespace(anchor.prefix).length > 0;
  const hasSuffix = normalizeWhitespace(anchor.suffix).length > 0;

  const prefixScore = hasPrefix ? computePrefixScore(anchor.prefix, actualPrefix) : 0;
  const suffixScore = hasSuffix ? computeSuffixScore(anchor.suffix, actualSuffix) : 0;

  const offsetScore =
    typeof anchor.startOffset === 'number'
      ? 1 / (1 + Math.abs(start - anchor.startOffset) / 1000)
      : 0.5;

  if (hasPrefix && hasSuffix) {
    return 0.45 * prefixScore + 0.45 * suffixScore + 0.1 * offsetScore;
  }
  if (hasPrefix) {
    return 0.85 * prefixScore + 0.15 * offsetScore;
  }
  if (hasSuffix) {
    return 0.85 * suffixScore + 0.15 * offsetScore;
  }
  return offsetScore;
}

function findBestMatch(fullText: string, anchor: NoteAnchor): CandidateMatch | null {
  if (!anchor.quote || anchor.quote.trim().length === 0) {
    return null;
  }

  // Tier 1: Exact substring occurrences
  const exactCandidates: CandidateMatch[] = [];
  let searchFrom = 0;
  while (searchFrom <= fullText.length - anchor.quote.length) {
    const idx = fullText.indexOf(anchor.quote, searchFrom);
    if (idx === -1) break;
    const end = idx + anchor.quote.length;
    exactCandidates.push({
      start: idx,
      end,
      score: scoreCandidate(fullText, idx, end, anchor),
    });
    searchFrom = idx + 1;
  }

  if (exactCandidates.length > 0) {
    exactCandidates.sort((a, b) => b.score - a.score);
    return exactCandidates[0] ?? null;
  }

  // Tier 2: Whitespace-normalized fallback (survives minor HTML whitespace/newline edits)
  const normalizedQuote = normalizeWhitespace(anchor.quote);
  if (!normalizedQuote) return null;

  const { normalized, startMap, endMap } = buildWhitespaceNormalizedMap(fullText);
  const fuzzyCandidates: CandidateMatch[] = [];
  let normFrom = 0;
  while (normFrom <= normalized.length - normalizedQuote.length) {
    const idx = normalized.indexOf(normalizedQuote, normFrom);
    if (idx === -1) break;
    const origStart = startMap[idx];
    const origEnd = endMap[idx + normalizedQuote.length - 1];
    if (origStart !== undefined && origEnd !== undefined) {
      fuzzyCandidates.push({
        start: origStart,
        end: origEnd,
        score: scoreCandidate(fullText, origStart, origEnd, anchor),
      });
    }
    normFrom = idx + 1;
  }

  if (fuzzyCandidates.length > 0) {
    fuzzyCandidates.sort((a, b) => b.score - a.score);
    return fuzzyCandidates[0] ?? null;
  }

  return null;
}

function resolveOffsetPosition(
  segments: TextSegment[],
  offset: number,
  isEnd: boolean,
): { node: Text; offset: number } | null {
  for (const segment of segments) {
    if (isEnd) {
      if (offset >= segment.start && offset <= segment.end) {
        return { node: segment.node, offset: offset - segment.start };
      }
    } else {
      if (offset >= segment.start && offset < segment.end) {
        return { node: segment.node, offset: offset - segment.start };
      }
    }
  }
  return null;
}

/**
 * Resolves a stored `NoteAnchor` back into a live DOM `Range` using quote matching
 * combined with 32-char prefix/suffix context disambiguation and whitespace-tolerant fallback.
 * Returns `null` if the quote can no longer be found (orphaned note).
 */
export function resolveAnchorToRange(
  anchor: NoteAnchor,
  root?: Node,
): Range | null {
  const container = getDefaultRoot(root);
  const index = buildTextIndex(container);
  if (index.segments.length === 0) return null;

  const best = findBestMatch(index.fullText, anchor);
  if (!best) return null;

  const startPos = resolveOffsetPosition(index.segments, best.start, false);
  const endPos = resolveOffsetPosition(index.segments, best.end, true);
  if (!startPos || !endPos) return null;

  const doc = getOwnerDocument(container);
  const range = doc.createRange();
  range.setStart(startPos.node, startPos.offset);
  range.setEnd(endPos.node, endPos.offset);
  return range;
}

/**
 * Restores and renders a single note's highlight onto the DOM.
 * Returns created `<mark>` elements, or an empty array if the note is orphaned.
 */
export function restoreHighlight(
  note: Pick<StudyNote, 'id' | 'anchor' | 'status'>,
  root?: Node,
): HTMLElement[] {
  const existing = queryHighlightMarks(note.id, root);
  if (existing.length > 0) {
    updateHighlightStatus(note.id, note.status, root);
    return existing;
  }

  const range = resolveAnchorToRange(note.anchor, root);
  if (!range) return [];
  return applyHighlightToRange(range, note.id, note.status, root);
}

export interface RestoreBatchResult {
  restoredIds: string[];
  orphanedIds: string[];
}

/**
 * Restores a batch of notes onto the DOM, separating restored vs. orphaned note IDs.
 */
export function restoreAllHighlights(
  notes: ReadonlyArray<Pick<StudyNote, 'id' | 'anchor' | 'status' | 'deleted'>>,
  root?: Node,
): RestoreBatchResult {
  const restoredIds: string[] = [];
  const orphanedIds: string[] = [];

  for (const note of notes) {
    if (note.deleted) continue;
    const marks = restoreHighlight(note, root);
    if (marks.length > 0) {
      restoredIds.push(note.id);
    } else {
      orphanedIds.push(note.id);
    }
  }

  return { restoredIds, orphanedIds };
}

export interface DynamicPageWatcherOptions {
  /** Called whenever normalized URL changes via SPA navigation (`pushState`/`replaceState`/`popstate`). */
  onUrlChange?: (newNormalizedUrl: string, previousNormalizedUrl: string) => void;
  /** Called after debounced non-extension DOM mutations settle (e.g. lazy-loaded docs/SPA content). */
  onDomMutate?: () => void;
  /** Debounce delay in milliseconds for MutationObserver callbacks. Defaults to 250ms. */
  debounceMs?: number;
  /** Root element to observe. Defaults to `document.body ?? document.documentElement`. */
  root?: Node;
  /** Window object to attach history/popstate hooks to. Defaults to `window`. */
  targetWindow?: Window;
}

export interface DynamicPageWatcher {
  readonly currentUrl: string;
  dispose(): void;
}

function isExtensionOwnedNode(node: Node): boolean {
  if (node.nodeType === Node.ELEMENT_NODE) {
    const el = node as Element;
    if (
      el.hasAttribute(STUDY_NOTE_ID_ATTR) ||
      el.hasAttribute('data-wsw-root') ||
      el.hasAttribute('data-wsw-ignore') ||
      el.tagName.toUpperCase() === 'WEB-STUDY-WORKBENCH-UI'
    ) {
      return true;
    }
  }
  let parent: Node | null = node.parentNode;
  while (parent && parent.nodeType === Node.ELEMENT_NODE) {
    const el = parent as Element;
    if (
      el.hasAttribute(STUDY_NOTE_ID_ATTR) ||
      el.hasAttribute('data-wsw-root') ||
      el.hasAttribute('data-wsw-ignore') ||
      el.tagName.toUpperCase() === 'WEB-STUDY-WORKBENCH-UI'
    ) {
      return true;
    }
    parent = parent.parentNode;
  }
  return false;
}

function isSelfTriggeredMutation(record: MutationRecord): boolean {
  if (record.type === 'childList') {
    const changedNodes = [
      ...Array.from(record.addedNodes),
      ...Array.from(record.removedNodes),
    ];
    if (changedNodes.length === 0) return true;
    return changedNodes.every((node) => isExtensionOwnedNode(node));
  }
  if (record.type === 'characterData') {
    return isExtensionOwnedNode(record.target);
  }
  return true;
}

/**
 * Watches dynamic SPA pages (GitHub, VitePress, Next.js, etc.) for:
 * 1. History API & popstate route changes (compared by normalized URL).
 * 2. Debounced DOM mutations (ignoring self-triggered highlight `<mark>` changes).
 */
export function createDynamicPageWatcher(
  options: DynamicPageWatcherOptions,
): DynamicPageWatcher {
  const win = options.targetWindow ?? window;
  const root = options.root ?? win.document.body ?? win.document.documentElement;
  const debounceMs = options.debounceMs ?? 250;

  let currentNormalizedUrl = normalizeUrl(win.location.href);
  let disposed = false;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const notifyUrlIfChanged = () => {
    if (disposed) return;
    const nextUrl = normalizeUrl(win.location.href);
    if (nextUrl !== currentNormalizedUrl) {
      const prevUrl = currentNormalizedUrl;
      currentNormalizedUrl = nextUrl;
      options.onUrlChange?.(nextUrl, prevUrl);
    }
  };

  const originalPushState = win.history.pushState.bind(win.history);
  const originalReplaceState = win.history.replaceState.bind(win.history);

  const patchedPushState: History['pushState'] = (...args) => {
    originalPushState(...args);
    notifyUrlIfChanged();
  };

  const patchedReplaceState: History['replaceState'] = (...args) => {
    originalReplaceState(...args);
    notifyUrlIfChanged();
  };

  win.history.pushState = patchedPushState;
  win.history.replaceState = patchedReplaceState;
  win.addEventListener('popstate', notifyUrlIfChanged);
  win.addEventListener('hashchange', notifyUrlIfChanged);

  let observer: MutationObserver | null = null;
  if (options.onDomMutate && typeof MutationObserver !== 'undefined' && root) {
    observer = new MutationObserver((records) => {
      if (disposed) return;
      const hasExternalMutation = records.some(
        (record) => !isSelfTriggeredMutation(record),
      );
      if (!hasExternalMutation) return;

      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (!disposed) {
          options.onDomMutate?.();
        }
      }, debounceMs);
    });

    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    activeWatchers.add(observer);
  }

  return {
    get currentUrl() {
      return currentNormalizedUrl;
    },
    dispose() {
      if (disposed) return;
      disposed = true;

      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }

      if (observer) {
        activeWatchers.delete(observer);
        observer.disconnect();
        observer = null;
      }

      win.removeEventListener('popstate', notifyUrlIfChanged);
      win.removeEventListener('hashchange', notifyUrlIfChanged);

      if (win.history.pushState === patchedPushState) {
        win.history.pushState = originalPushState;
      }
      if (win.history.replaceState === patchedReplaceState) {
        win.history.replaceState = originalReplaceState;
      }
    },
  };
}
