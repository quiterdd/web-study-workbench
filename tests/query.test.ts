import { describe, expect, it } from 'vitest';
import {
  computeKnowledgeFacets,
  extractDomain,
  filterNotes,
} from '@/core/query';
import type { StudyNote } from '@/types';

const SAMPLE_NOTES: StudyNote[] = [
  {
    id: '1',
    url: 'https://github.com/wxt-dev/wxt',
    pageTitle: 'WXT Framework',
    anchor: { quote: 'Next-gen web extension framework', prefix: '', suffix: '' },
    status: 'highlight',
    comment: 'Great for Chrome and Firefox',
    tags: ['wxt', 'extension'],
    createdAt: 100,
    updatedAt: 100,
    deleted: false,
  },
  {
    id: '2',
    url: 'https://developer.mozilla.org/en-US/docs/Web/API/ShadowRoot',
    pageTitle: 'ShadowRoot - MDN',
    anchor: { quote: 'encapsulated shadow DOM tree', prefix: '', suffix: '' },
    status: 'question',
    comment: 'How do CSS custom properties cross shadow boundaries?',
    tags: ['css', 'shadow-dom'],
    ankiCard: {
      front: 'Do CSS custom properties inherit into Shadow DOM?',
      back: 'Yes, CSS custom properties inherit across shadow boundaries.',
    },
    createdAt: 200,
    updatedAt: 200,
    deleted: false,
  },
  {
    id: '3',
    url: 'https://github.com/facebook/react',
    pageTitle: 'React Repo',
    anchor: { quote: 'Deleted note', prefix: '', suffix: '' },
    status: 'resolved',
    comment: '',
    tags: ['react'],
    createdAt: 300,
    updatedAt: 300,
    deleted: true,
  },
];

describe('core/query', () => {
  it('extracts lowercase domains and handles invalid URLs safely', () => {
    expect(extractDomain('https://GitHub.com/wxt-dev/wxt')).toBe('github.com');
    expect(extractDomain('not-a-valid-url')).toBe('unknown');
  });

  it('filters notes by status, domain, tag, and multi-token full-text search', () => {
    expect(filterNotes(SAMPLE_NOTES, {})).toHaveLength(2);
    expect(filterNotes(SAMPLE_NOTES, { status: 'question' }).map((n) => n.id)).toEqual([
      '2',
    ]);
    expect(
      filterNotes(SAMPLE_NOTES, { domain: 'github.com' }).map((n) => n.id),
    ).toEqual(['1']);
    expect(filterNotes(SAMPLE_NOTES, { tag: 'shadow-dom' }).map((n) => n.id)).toEqual([
      '2',
    ]);
    // Multi-keyword AND match across pageTitle + ankiCard
    expect(
      filterNotes(SAMPLE_NOTES, { query: 'MDN inherit' }).map((n) => n.id),
    ).toEqual(['2']);
  });

  it('computes accurate status, domain, tag, and Anki card facets', () => {
    const facets = computeKnowledgeFacets(SAMPLE_NOTES);
    expect(facets.total).toBe(2);
    expect(facets.byStatus).toEqual({
      highlight: 1,
      question: 1,
      deep_dive: 0,
      resolved: 0,
    });
    expect(facets.ankiCardCount).toBe(1);
    expect(facets.domains).toEqual([
      { domain: 'developer.mozilla.org', count: 1 },
      { domain: 'github.com', count: 1 },
    ]);
    expect(facets.tags.map((t) => t.tag)).toEqual([
      'css',
      'extension',
      'shadow-dom',
      'wxt',
    ]);
  });
});
