import type { NoteStatus, StudyNote } from '@/types';

export interface NoteFilterCriteria {
  status?: 'all' | NoteStatus;
  domain?: 'all' | string;
  tag?: 'all' | string;
  query?: string;
}

export interface DomainFacet {
  domain: string;
  count: number;
}

export interface TagFacet {
  tag: string;
  count: number;
}

export interface KnowledgeFacets {
  total: number;
  byStatus: Record<NoteStatus, number>;
  domains: DomainFacet[];
  tags: TagFacet[];
  ankiCardCount: number;
}

/**
 * Extracts a clean lowercase hostname from a URL for domain-based filtering.
 */
export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return 'unknown';
  }
}

/**
 * Filters active notes by learning status, website domain, tag, and full-text search query
 * (matching quote, comment, page title, URL, tags, and Anki card front/back).
 */
export function filterNotes(
  notes: readonly StudyNote[],
  criteria: NoteFilterCriteria,
): StudyNote[] {
  const statusFilter = criteria.status ?? 'all';
  const domainFilter = criteria.domain ?? 'all';
  const tagFilter = criteria.tag ?? 'all';
  const tokens = (criteria.query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return notes.filter((note) => {
    if (note.deleted) return false;
    if (statusFilter !== 'all' && note.status !== statusFilter) return false;
    if (domainFilter !== 'all' && extractDomain(note.url) !== domainFilter) {
      return false;
    }
    if (tagFilter !== 'all' && !note.tags.includes(tagFilter)) return false;

    if (tokens.length > 0) {
      const haystack = [
        note.anchor.quote,
        note.comment,
        note.pageTitle,
        note.url,
        note.tags.join(' '),
        note.ankiCard?.front ?? '',
        note.ankiCard?.back ?? '',
      ]
        .join('\n')
        .toLowerCase();

      for (const token of tokens) {
        if (!haystack.includes(token)) {
          return false;
        }
      }
    }

    return true;
  });
}

/**
 * Aggregates status counts, domain facets, tag facets, and Anki card counts
 * across all active notes.
 */
export function computeKnowledgeFacets(notes: readonly StudyNote[]): KnowledgeFacets {
  const byStatus: Record<NoteStatus, number> = {
    highlight: 0,
    question: 0,
    deep_dive: 0,
    resolved: 0,
  };
  const domainMap = new Map<string, number>();
  const tagMap = new Map<string, number>();

  let total = 0;
  let ankiCardCount = 0;

  for (const note of notes) {
    if (note.deleted) continue;
    total += 1;
    byStatus[note.status] += 1;

    const domain = extractDomain(note.url);
    domainMap.set(domain, (domainMap.get(domain) ?? 0) + 1);

    for (const tag of note.tags) {
      tagMap.set(tag, (tagMap.get(tag) ?? 0) + 1);
    }

    if (note.ankiCard && (note.ankiCard.front.trim() || note.ankiCard.back.trim())) {
      ankiCardCount += 1;
    }
  }

  const domains: DomainFacet[] = Array.from(domainMap.entries())
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain));

  const tags: TagFacet[] = Array.from(tagMap.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

  return {
    total,
    byStatus,
    domains,
    tags,
    ankiCardCount,
  };
}
