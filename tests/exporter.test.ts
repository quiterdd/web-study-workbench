import { describe, expect, it } from 'vitest';
import {
  escapeAnkiTsvField,
  exportToAnkiTsv,
  exportToJson,
  exportToMarkdown,
  formatAnkiTags,
  mergeNotesByLww,
  parseNotesFromJson,
} from '@/core/exporter';
import type { StudyNote } from '@/types';

function makeNote(overrides: Partial<StudyNote> = {}): StudyNote {
  return {
    id: 'note-1',
    url: 'https://docs.example.com/guide',
    pageTitle: 'Guide Doc',
    anchor: {
      quote: 'Local-first software keeps data on your device.',
      prefix: 'In modern apps, ',
      suffix: ' Sync is optional.',
      startOffset: 16,
    },
    status: 'highlight',
    comment: 'Important core concept',
    tags: ['local-first', 'architecture'],
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deleted: false,
    ...overrides,
  };
}

describe('core/exporter', () => {
  it('exports and parses JSON backups (both wrapped payload and raw array) and rejects malformed JSON', () => {
    const note = makeNote({
      url: 'https://docs.example.com/guide?utm_source=x#top',
      ankiCard: { front: 'What is Local-First?', back: 'Data lives locally first.' },
    });

    const json = exportToJson([note], 1_700_000_123_000);
    const parsed = parseNotesFromJson(json);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.id).toBe('note-1');
    expect(parsed[0]?.url).toBe('https://docs.example.com/guide');
    expect(parsed[0]?.ankiCard).toEqual({
      front: 'What is Local-First?',
      back: 'Data lives locally first.',
    });

    // Also supports plain array format
    const rawArrayParsed = parseNotesFromJson(JSON.stringify([note]));
    expect(rawArrayParsed).toHaveLength(1);

    // Rejects invalid JSON / invalid shape
    expect(() => parseNotesFromJson('{not-json')).toThrow();
    expect(() => parseNotesFromJson(JSON.stringify({ hello: 'world' }))).toThrow();
  });

  it('merges imported notes by id and updatedAt (LWW) without resurrecting newer soft deletes', () => {
    const localOlder = makeNote({
      id: 'n-update',
      comment: 'old local comment',
      updatedAt: 1000,
    });
    const localNewerDeleted = makeNote({
      id: 'n-deleted',
      deleted: true,
      updatedAt: 5000,
    });
    const localSame = makeNote({
      id: 'n-same',
      comment: 'unchanged',
      updatedAt: 2000,
    });

    const incomingNewer = makeNote({
      id: 'n-update',
      comment: 'newer imported comment',
      updatedAt: 3000,
    });
    const incomingStaleAlive = makeNote({
      id: 'n-deleted',
      deleted: false,
      updatedAt: 4000, // older than local tombstone (5000) -> MUST be skipped
    });
    const incomingBrandNew = makeNote({
      id: 'n-new',
      comment: 'brand new note',
      updatedAt: 6000,
    });

    const result = mergeNotesByLww(
      [localOlder, localNewerDeleted, localSame],
      [incomingNewer, incomingStaleAlive, incomingBrandNew, localSame],
    );

    expect(result.added).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.toUpsert.map((n) => n.id).sort()).toEqual(['n-new', 'n-update']);

    const mergedDeleted = result.merged.find((n) => n.id === 'n-deleted');
    expect(mergedDeleted?.deleted).toBe(true);
    expect(result.merged.find((n) => n.id === 'n-update')?.comment).toBe(
      'newer imported comment',
    );
  });

  it('exports clean Markdown grouped by page or by learning status and excludes deleted notes', () => {
    const notes = [
      makeNote({
        id: 'n1',
        url: 'https://a.dev/intro',
        pageTitle: 'Page A',
        status: 'question',
        anchor: { quote: 'Line 1\nLine 2', prefix: '', suffix: '' },
        comment: 'Need to verify this',
      }),
      makeNote({
        id: 'n2',
        url: 'https://b.dev/deep',
        pageTitle: 'Page B',
        status: 'resolved',
        ankiCard: { front: 'Q?', back: 'A!' },
      }),
      makeNote({
        id: 'n3',
        url: 'https://a.dev/intro',
        pageTitle: 'Page A',
        deleted: true,
      }),
    ];

    const byPage = exportToMarkdown(notes, {
      groupBy: 'page',
      exportedAt: 1_700_000_000_000,
    });
    expect(byPage).toContain('共 2 条笔记');
    expect(byPage).toContain('## Page A');
    expect(byPage).toContain('## Page B');
    expect(byPage).toContain('> Line 1\n> Line 2');
    expect(byPage).toContain('**Anki 正面**：Q?');

    const byStatus = exportToMarkdown(notes, {
      groupBy: 'status',
      exportedAt: 1_700_000_000_000,
    });
    expect(byStatus).toContain('## 疑问 (1)');
    expect(byStatus).toContain('## 已掌握 (1)');
    expect(byStatus).not.toContain('## 待深挖');
    expect(byStatus.indexOf('## 疑问')).toBeLessThan(byStatus.indexOf('## 已掌握'));
  });

  it('exports Anki TSV with custom ankiCard priority, default fallback, and safe tab/newline escaping', () => {
    const customCardNote = makeNote({
      id: 'c1',
      ankiCard: {
        front: 'What is\tShadow DOM?\nExplain briefly.',
        back: 'Encapsulated DOM tree\r\nwith isolated CSS.',
      },
      tags: ['web components', 'shadow-dom', 'web components'],
    });

    const fallbackNote = makeNote({
      id: 'c2',
      pageTitle: 'MDN Web Docs',
      anchor: {
        quote: 'TreeWalker traverses\tnodes',
        prefix: '',
        suffix: '',
      },
      comment: 'Useful for cross-node\nhighlighting',
      tags: ['dom'],
    });

    const deletedNote = makeNote({
      id: 'c3',
      deleted: true,
    });

    const tsv = exportToAnkiTsv([customCardNote, fallbackNote, deletedNote]);
    const rows = tsv.split('\n');
    expect(rows).toHaveLength(2);

    // Row 1: custom ankiCard used, tabs -> spaces, newlines -> <br>, space in tag -> _
    const cols1 = rows[0]!.split('\t');
    expect(cols1).toHaveLength(3);
    expect(cols1[0]).toBe('What is Shadow DOM?<br>Explain briefly.');
    expect(cols1[1]).toBe('Encapsulated DOM tree<br>with isolated CSS.');
    expect(cols1[2]).toBe('web_components shadow-dom');

    // Row 2: default fallback -> Front = quote + pageTitle, Back = comment
    const cols2 = rows[1]!.split('\t');
    expect(cols2).toHaveLength(3);
    expect(cols2[0]).toBe('TreeWalker traverses nodes<br>（MDN Web Docs）');
    expect(cols2[1]).toBe('Useful for cross-node<br>highlighting');
    expect(cols2[2]).toBe('dom');

    expect(escapeAnkiTsvField('a\tb\nc')).toBe('a b<br>c');
    expect(formatAnkiTags(['  hello world ', 'foo\tbar'])).toBe('hello_world foo_bar');
  });
});
