import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STUDY_NOTE_ID_ATTR,
  STUDY_NOTE_STATUS_ATTR,
  applyHighlightToRange,
  clearAllHighlights,
  createDynamicPageWatcher,
  extractAnchorFromRange,
  extractAnchorFromSelection,
  removeHighlight,
  resolveAnchorToRange,
  restoreAllHighlights,
  restoreHighlight,
  updateHighlightStatus,
} from '@/core/anchor';
import type { StudyNote } from '@/types';

describe('core/anchor', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('safely highlights across deeply nested tags (code, strong, a, p) without breaking DOM or click events', () => {
    container.innerHTML =
      '<article>' +
      '<p id="p1">Intro text before <code>const engine = "WXT"</code> and <a id="doc-link" href="https://wxt.dev"><strong>cross-node anchor</strong></a>.</p>' +
      '<p id="p2">Second paragraph continues <em>smoothly here</em> for testing.</p>' +
      '</article>';

    const originalHtml = container.innerHTML;
    const link = container.querySelector<HTMLAnchorElement>('#doc-link')!;
    const onLinkClick = vi.fn((e: MouseEvent) => e.preventDefault());
    link.addEventListener('click', onLinkClick);

    const codeText = container.querySelector('code')!.firstChild as Text;
    const emText = container.querySelector('em')!.firstChild as Text;

    // Selection spans from inside <code>, across <a><strong>, across </p><p>, into <em>
    const range = document.createRange();
    range.setStart(codeText, 6); // 'engine = "WXT"'
    range.setEnd(emText, 8); // 'smoothly'

    const anchor = extractAnchorFromRange(range, container);
    expect(anchor).not.toBeNull();
    expect(anchor!.quote).toBe(
      'engine = "WXT" and cross-node anchor.Second paragraph continues smoothly',
    );
    expect(anchor!.prefix.length).toBeLessThanOrEqual(32);
    expect(anchor!.prefix.endsWith('const ')).toBe(true);
    expect(anchor!.suffix.startsWith(' here')).toBe(true);

    const marks = applyHighlightToRange(range, 'note-cross-1', 'deep_dive', container);
    expect(marks.length).toBeGreaterThanOrEqual(4);

    // Every <mark> has proper note id & status attributes and never reparents host elements
    for (const mark of marks) {
      expect(mark.tagName).toBe('MARK');
      expect(mark.getAttribute(STUDY_NOTE_ID_ATTR)).toBe('note-cross-1');
      expect(mark.getAttribute(STUDY_NOTE_STATUS_ATTR)).toBe('deep_dive');
    }

    // Host structure & link click listener remain intact
    expect(container.querySelector('code mark')?.textContent).toBe('engine = "WXT"');
    expect(container.querySelector('#doc-link strong mark')?.textContent).toBe(
      'cross-node anchor',
    );
    expect(container.querySelector('em mark')?.textContent).toBe('smoothly');

    // Clicking inside the highlighted text inside <a> still bubbles to <a>'s listener
    const markInsideLink = container.querySelector<HTMLElement>('#doc-link mark')!;
    markInsideLink.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    expect(onLinkClick).toHaveBeenCalledTimes(1);

    // Updating status updates every segment in place
    const updatedCount = updateHighlightStatus('note-cross-1', 'resolved', container);
    expect(updatedCount).toBe(marks.length);
    for (const mark of marks) {
      expect(mark.getAttribute(STUDY_NOTE_STATUS_ATTR)).toBe('resolved');
    }

    // Removing highlight losslessly restores exact original DOM & merges split TextNodes
    const removedCount = removeHighlight('note-cross-1', container);
    expect(removedCount).toBe(marks.length);
    expect(container.querySelectorAll(`mark[${STUDY_NOTE_ID_ATTR}]`).length).toBe(0);
    expect(container.innerHTML).toBe(originalHtml);
    expect(container.querySelector('code')!.childNodes.length).toBe(1);
    expect(container.querySelector('em')!.childNodes.length).toBe(1);

    // Restoring from saved NoteAnchor reproduces the exact cross-node highlight
    const restoredMarks = restoreHighlight(
      { id: 'note-cross-1', anchor: anchor!, status: 'question' },
      container,
    );
    expect(restoredMarks.length).toBe(marks.length);
    expect(
      restoredMarks.map((m) => m.textContent).join(''),
    ).toBe(anchor!.quote);
  });

  it('accurately disambiguates duplicate keywords on the page via 32-char prefix/suffix context', () => {
    container.innerHTML = `
      <p id="p1">First mention: Shadow DOM isolates component styles cleanly.</p>
      <p id="p2">Second mention: Shadow DOM prevents host CSS leaks.</p>
      <p id="p3">Third mention in technical guide: Shadow DOM keeps Tailwind scoped safely.</p>
      <p id="p4">Fourth mention: Shadow DOM works in Chrome and Firefox.</p>
    `;

    const p3Text = container.querySelector('#p3')!.firstChild as Text;
    const targetStart = p3Text.data.indexOf('Shadow DOM');
    const range = document.createRange();
    range.setStart(p3Text, targetStart);
    range.setEnd(p3Text, targetStart + 'Shadow DOM'.length);

    const anchor = extractAnchorFromRange(range, container)!;
    expect(anchor.quote).toBe('Shadow DOM');
    expect(anchor.prefix).toHaveLength(32);
    expect(anchor.prefix).toBe('ird mention in technical guide: ');
    expect(anchor.suffix).toHaveLength(32);
    expect(anchor.suffix).toContain(' keeps Tailwind scoped safely.');

    // Simulate minor page change before target paragraph (shifts global offsets)
    const banner = document.createElement('div');
    banner.textContent = 'Dynamic announcement banner inserted above article content. ';
    container.prepend(banner);

    const resolved = resolveAnchorToRange(anchor, container);
    expect(resolved).not.toBeNull();
    expect(resolved!.toString()).toBe('Shadow DOM');

    const marks = applyHighlightToRange(resolved, 'note-dup-3', 'highlight', container);
    expect(marks).toHaveLength(1);
    expect(marks[0]?.closest('p')?.id).toBe('p3');
    expect(container.querySelector('#p1 mark')).toBeNull();
    expect(container.querySelector('#p2 mark')).toBeNull();
    expect(container.querySelector('#p4 mark')).toBeNull();
  });

  it('falls back to whitespace-normalized matching when minor HTML formatting changes occur', () => {
    container.innerHTML =
      '<p>Before text <span>local-first\n   study   workbench</span> after text.</p>';

    const resolved = resolveAnchorToRange(
      {
        quote: 'local-first study workbench',
        prefix: 'Before text ',
        suffix: ' after text.',
      },
      container,
    );

    expect(resolved).not.toBeNull();
    const marks = applyHighlightToRange(resolved, 'note-ws-1', 'highlight', container);
    expect(marks).toHaveLength(1);
    expect(marks[0]?.textContent?.replace(/\s+/g, ' ')).toBe(
      'local-first study workbench',
    );
  });

  it('handles empty, collapsed, whitespace-only selections and ignored elements safely', () => {
    container.innerHTML =
      '<p id="p1">   \n\t  Hello world</p>' +
      '<script>const secret = "Hello world";</script>' +
      '<web-study-workbench-ui><span>Hello world</span></web-study-workbench-ui>';

    const p1Text = container.querySelector('#p1')!.firstChild as Text;

    // Collapsed range
    const collapsed = document.createRange();
    collapsed.setStart(p1Text, 5);
    collapsed.setEnd(p1Text, 5);
    expect(extractAnchorFromRange(collapsed, container)).toBeNull();
    expect(applyHighlightToRange(collapsed, 'n1', 'highlight', container)).toEqual([]);

    // Whitespace-only range
    const wsRange = document.createRange();
    wsRange.setStart(p1Text, 0);
    wsRange.setEnd(p1Text, 5);
    expect(extractAnchorFromRange(wsRange, container)).toBeNull();
    expect(applyHighlightToRange(wsRange, 'n2', 'highlight', container)).toEqual([]);

    // Null/empty selection
    expect(extractAnchorFromRange(null, container)).toBeNull();
    expect(extractAnchorFromSelection(null, container)).toBeNull();

    // Ignored <script> and <web-study-workbench-ui> are never matched
    const restored = restoreHighlight(
      {
        id: 'n3',
        anchor: { quote: 'const secret', prefix: '', suffix: '' },
        status: 'highlight',
      },
      container,
    );
    expect(restored).toEqual([]);

    // Batch restore reports orphaned notes cleanly and skips deleted notes
    const notes: Array<Pick<StudyNote, 'id' | 'anchor' | 'status' | 'deleted'>> = [
      {
        id: 'live-1',
        anchor: { quote: 'Hello world', prefix: '', suffix: '' },
        status: 'highlight',
        deleted: false,
      },
      {
        id: 'orphan-1',
        anchor: { quote: 'Removed sentence', prefix: '', suffix: '' },
        status: 'question',
        deleted: false,
      },
      {
        id: 'deleted-1',
        anchor: { quote: 'Hello world', prefix: '', suffix: '' },
        status: 'resolved',
        deleted: true,
      },
    ];
    const batch = restoreAllHighlights(notes, container);
    expect(batch.restoredIds).toEqual(['live-1']);
    expect(batch.orphanedIds).toEqual(['orphan-1']);

    // Element-boundary range (e.g. selectNodeContents on an entire paragraph with nested tags)
    const p = document.createElement('p');
    p.innerHTML = 'Entire <code>element</code> range <strong>selected</strong>.';
    container.appendChild(p);
    const elRange = document.createRange();
    elRange.selectNodeContents(p);
    const elAnchor = extractAnchorFromRange(elRange, container);
    expect(elAnchor?.quote).toBe('Entire element range selected.');
    const elMarks = applyHighlightToRange(elRange, 'el-range-1', 'highlight', container);
    expect(elMarks.length).toBe(5);
    expect(removeHighlight('el-range-1', container)).toBe(5);

    // Clear all highlights cleans up completely
    expect(clearAllHighlights(container)).toBe(1);
    expect(container.querySelectorAll(`mark[${STUDY_NOTE_ID_ATTR}]`).length).toBe(0);
  });

  it('tracks SPA pushState/replaceState/popstate navigation and debounced DOM mutations without self-triggering', async () => {
    vi.useFakeTimers();

    const onUrlChange = vi.fn();
    const onDomMutate = vi.fn();

    window.history.replaceState({}, '', '/docs/start');

    const watcher = createDynamicPageWatcher({
      root: container,
      debounceMs: 150,
      onUrlChange,
      onDomMutate,
    });

    // Hash-only or tracking-param-only changes must NOT trigger onUrlChange
    window.history.pushState({}, '', '/docs/start#section-1');
    window.history.replaceState({}, '', '/docs/start?utm_source=test#section-2');
    expect(onUrlChange).not.toHaveBeenCalled();

    // Real SPA route navigation triggers onUrlChange once with normalized URLs
    window.history.pushState({}, '', '/docs/architecture?spm=123#top');
    expect(onUrlChange).toHaveBeenCalledTimes(1);
    expect(onUrlChange.mock.calls[0]?.[0]).toMatch(/\/docs\/architecture$/);

    // Popstate navigation also triggers onUrlChange when URL changes
    window.history.replaceState({}, '', '/docs/testing');
    expect(onUrlChange).toHaveBeenCalledTimes(2);

    // Multiple rapid external DOM mutations are debounced into a single callback
    const p1 = document.createElement('p');
    p1.textContent = 'Lazy-loaded paragraph one.';
    const p2 = document.createElement('p');
    p2.textContent = 'Lazy-loaded paragraph two.';
    container.appendChild(p1);
    container.appendChild(p2);

    await Promise.resolve();
    vi.advanceTimersByTime(100);
    expect(onDomMutate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60);
    expect(onDomMutate).toHaveBeenCalledTimes(1);

    // Internal highlight & removal mutations MUST NOT re-trigger onDomMutate
    const textNode = p1.firstChild as Text;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 11);
    applyHighlightToRange(range, 'self-note', 'highlight', container);
    removeHighlight('self-note', container);

    await Promise.resolve();
    vi.advanceTimersByTime(300);
    expect(onDomMutate).toHaveBeenCalledTimes(1);

    // Dispose cleans up history patches and observer
    watcher.dispose();
    window.history.pushState({}, '', '/docs/after-dispose');
    expect(onUrlChange).toHaveBeenCalledTimes(2);
  });
});
