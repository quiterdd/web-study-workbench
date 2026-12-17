import {
  NOTE_STATUS_VALUES,
  type AnkiCard,
  type NoteStatus,
  type StudyNote,
} from '@/types';
import { normalizeUrl } from './url';

export interface StudyBackupPayload {
  schemaVersion: 1;
  app: 'web-study-workbench';
  exportedAt: number;
  notes: StudyNote[];
}

export interface MergeNotesResult {
  merged: StudyNote[];
  toUpsert: StudyNote[];
  added: number;
  updated: number;
  skipped: number;
}

export type MarkdownGroupBy = 'page' | 'status';

export interface MarkdownExportOptions {
  groupBy?: MarkdownGroupBy;
  includeDeleted?: boolean;
  exportedAt?: number;
}

export interface AnkiExportOptions {
  includeDeleted?: boolean;
  includeHeaderDirectives?: boolean;
}

const STATUS_LABELS: Readonly<Record<NoteStatus, string>> = {
  highlight: '重点',
  question: '疑问',
  deep_dive: '待深挖',
  resolved: '已掌握',
};

const STATUS_EXPORT_ORDER: readonly NoteStatus[] = [
  'question',
  'deep_dive',
  'highlight',
  'resolved',
];

const VALID_STATUS_SET: ReadonlySet<string> = new Set(NOTE_STATUS_VALUES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateAndNormalizeNote(raw: unknown): StudyNote | null {
  if (!isRecord(raw)) return null;

  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const url = typeof raw.url === 'string' ? normalizeUrl(raw.url) : '';
  if (!id || !url) return null;

  if (!isRecord(raw.anchor) || typeof raw.anchor.quote !== 'string') {
    return null;
  }

  const rawStatus = typeof raw.status === 'string' ? raw.status : 'highlight';
  const status: NoteStatus = VALID_STATUS_SET.has(rawStatus)
    ? (rawStatus as NoteStatus)
    : 'highlight';

  const pageTitle = typeof raw.pageTitle === 'string' ? raw.pageTitle : '';
  const comment = typeof raw.comment === 'string' ? raw.comment : '';
  const tags = Array.isArray(raw.tags)
    ? Array.from(
        new Set(
          raw.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      )
    : [];

  let ankiCard: AnkiCard | undefined;
  if (
    isRecord(raw.ankiCard) &&
    typeof raw.ankiCard.front === 'string' &&
    typeof raw.ankiCard.back === 'string'
  ) {
    const front = raw.ankiCard.front;
    const back = raw.ankiCard.back;
    if (front.trim() || back.trim()) {
      ankiCard = { front, back };
    }
  }

  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt)
      ? raw.createdAt
      : Date.now();
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
      ? raw.updatedAt
      : createdAt;

  const deleted = Boolean(raw.deleted);

  return {
    id,
    url,
    pageTitle,
    anchor: {
      quote: raw.anchor.quote,
      prefix: typeof raw.anchor.prefix === 'string' ? raw.anchor.prefix : '',
      suffix: typeof raw.anchor.suffix === 'string' ? raw.anchor.suffix : '',
      ...(typeof raw.anchor.startOffset === 'number' &&
      Number.isFinite(raw.anchor.startOffset)
        ? { startOffset: raw.anchor.startOffset }
        : {}),
    },
    status,
    comment,
    tags,
    ...(ankiCard ? { ankiCard } : {}),
    createdAt,
    updatedAt,
    deleted,
  };
}

/**
 * Exports StudyNotes to a standard versioned JSON backup string.
 */
export function exportToJson(
  notes: readonly StudyNote[],
  exportedAt: number = Date.now(),
): string {
  const payload: StudyBackupPayload = {
    schemaVersion: 1,
    app: 'web-study-workbench',
    exportedAt,
    notes: [...notes].sort((a, b) => a.createdAt - b.createdAt),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses and validates StudyNotes from either a versioned `StudyBackupPayload` JSON
 * or a plain `StudyNote[]` JSON array. Throws on malformed JSON or unsupported structure.
 */
export function parseNotesFromJson(jsonText: string): StudyNote[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('无效的 JSON 文件格式，请检查文件内容。');
  }

  let rawList: unknown[];
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (isRecord(parsed) && Array.isArray(parsed.notes)) {
    rawList = parsed.notes;
  } else {
    throw new Error('JSON 缺少有效的 notes 数组字段。');
  }

  const validNotes: StudyNote[] = [];
  for (const item of rawList) {
    const normalized = validateAndNormalizeNote(item);
    if (normalized) {
      validNotes.push(normalized);
    }
  }

  if (rawList.length > 0 && validNotes.length === 0) {
    throw new Error('导入文件中未包含任何符合规范的笔记记录。');
  }

  return validNotes;
}

/**
 * Smartly merges incoming imported notes with existing local notes by `id` and `updatedAt` (LWW).
 * Prevents older backups from overwriting newer local edits or resurrecting newer soft deletions.
 */
export function mergeNotesByLww(
  existing: readonly StudyNote[],
  incoming: readonly StudyNote[],
): MergeNotesResult {
  const map = new Map<string, StudyNote>();
  for (const note of existing) {
    map.set(note.id, note);
  }

  const toUpsert: StudyNote[] = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;

  // Deduplicate incoming by id first (keeping latest updatedAt if duplicate IDs appear in file)
  const dedupedIncoming = new Map<string, StudyNote>();
  for (const note of incoming) {
    const prev = dedupedIncoming.get(note.id);
    if (!prev || note.updatedAt > prev.updatedAt) {
      dedupedIncoming.set(note.id, note);
    }
  }

  for (const incomingNote of dedupedIncoming.values()) {
    const localNote = map.get(incomingNote.id);
    if (!localNote) {
      map.set(incomingNote.id, incomingNote);
      toUpsert.push(incomingNote);
      added += 1;
    } else if (incomingNote.updatedAt > localNote.updatedAt) {
      map.set(incomingNote.id, incomingNote);
      toUpsert.push(incomingNote);
      updated += 1;
    } else {
      skipped += 1;
    }
  }

  return {
    merged: Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt),
    toUpsert,
    added,
    updated,
    skipped,
  };
}

function formatBlockquote(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

function formatDateIso(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

function renderMarkdownNoteEntry(
  note: StudyNote,
  options: { showSourceLink: boolean; showStatusBadge: boolean },
): string {
  const lines: string[] = [];

  const metaParts: string[] = [];
  if (options.showStatusBadge) {
    metaParts.push(`**[${STATUS_LABELS[note.status]}]**`);
  }
  if (note.tags.length > 0) {
    metaParts.push(note.tags.map((t) => `\`#${t}\``).join(' '));
  }
  metaParts.push(`*${formatDateIso(note.updatedAt)}*`);

  lines.push(`- ${metaParts.join(' · ')}`);
  if (options.showSourceLink) {
    const title = note.pageTitle.trim() || note.url;
    lines.push(`  - 来源：[${title}](${note.url})`);
  }

  lines.push('');
  lines.push(formatBlockquote(note.anchor.quote));

  if (note.comment.trim()) {
    lines.push('');
    lines.push(`**批注**：${note.comment.trim()}`);
  }

  if (note.ankiCard && (note.ankiCard.front.trim() || note.ankiCard.back.trim())) {
    lines.push('');
    lines.push(`- **Anki 正面**：${note.ankiCard.front.trim()}`);
    lines.push(`- **Anki 背面**：${note.ankiCard.back.trim()}`);
  }

  return lines.join('\n');
}

/**
 * Exports StudyNotes to clean, readable Markdown grouped either by webpage or by learning status.
 */
export function exportToMarkdown(
  notes: readonly StudyNote[],
  options: MarkdownExportOptions = {},
): string {
  const groupBy = options.groupBy ?? 'page';
  const includeDeleted = options.includeDeleted ?? false;
  const exportedAt = options.exportedAt ?? Date.now();

  const targetNotes = includeDeleted
    ? [...notes]
    : notes.filter((note) => !note.deleted);

  const headerLines = [
    '# Web Study Workbench 学习笔记',
    '',
    `> 导出日期：${formatDateIso(exportedAt)} · 共 ${targetNotes.length} 条笔记 · 分组方式：${groupBy === 'page' ? '按网页' : '按学习状态'}`,
  ];

  if (targetNotes.length === 0) {
    return `${headerLines.join('\n')}\n\n*暂无可导出的笔记。*\n`;
  }

  const sections: string[] = [headerLines.join('\n')];

  if (groupBy === 'page') {
    const grouped = new Map<string, StudyNote[]>();
    for (const note of targetNotes) {
      const list = grouped.get(note.url);
      if (list) {
        list.push(note);
      } else {
        grouped.set(note.url, [note]);
      }
    }

    for (const [url, groupNotes] of grouped.entries()) {
      const sorted = [...groupNotes].sort((a, b) => a.createdAt - b.createdAt);
      const title = sorted.find((n) => n.pageTitle.trim())?.pageTitle.trim() || url;
      const body = sorted
        .map((n) =>
          renderMarkdownNoteEntry(n, {
            showSourceLink: false,
            showStatusBadge: true,
          }),
        )
        .join('\n\n---\n\n');

      sections.push(`## ${title}\n\n来源：[${url}](${url})\n\n${body}`);
    }
  } else {
    for (const status of STATUS_EXPORT_ORDER) {
      const groupNotes = targetNotes
        .filter((n) => n.status === status)
        .sort((a, b) => b.updatedAt - a.updatedAt);

      if (groupNotes.length === 0) continue;

      const body = groupNotes
        .map((n) =>
          renderMarkdownNoteEntry(n, {
            showSourceLink: true,
            showStatusBadge: false,
          }),
        )
        .join('\n\n---\n\n');

      sections.push(`## ${STATUS_LABELS[status]} (${groupNotes.length})\n\n${body}`);
    }
  }

  return `${sections.join('\n\n')}\n`;
}

/**
 * Escapes tabs and newlines in a single Anki TSV field so each card stays strictly
 * on a single 3-column TSV row compatible with Anki Desktop and AnkiDroid.
 */
export function escapeAnkiTsvField(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/\n/g, '<br>')
    .trim();
}

/**
 * Formats tags for Anki's space-delimited tag column (internal spaces become underscores).
 */
export function formatAnkiTags(tags: readonly string[]): string {
  const cleaned: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const normalized = raw.trim().replace(/[\s\t\r\n]+/g, '_');
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      cleaned.push(normalized);
    }
  }
  return cleaned.join(' ');
}

/**
 * Exports StudyNotes to an Anki / AnkiDroid compatible `.tsv` file:
 * `Front\tBack\tTags`
 * - Uses `note.ankiCard` when present.
 * - Otherwise defaults Front to "quote + pageTitle" and Back to `note.comment`.
 */
export function exportToAnkiTsv(
  notes: readonly StudyNote[],
  options: AnkiExportOptions = {},
): string {
  const includeDeleted = options.includeDeleted ?? false;
  const targetNotes = includeDeleted
    ? [...notes]
    : notes.filter((note) => !note.deleted);

  const rows: string[] = [];
  if (options.includeHeaderDirectives) {
    rows.push('#separator:tab');
    rows.push('#html:true');
  }

  for (const note of targetNotes) {
    const hasCustomFront = Boolean(note.ankiCard?.front.trim());
    const hasCustomBack = Boolean(note.ankiCard?.back.trim());

    const defaultFront = note.pageTitle.trim()
      ? `${note.anchor.quote}\n（${note.pageTitle.trim()}）`
      : note.anchor.quote;

    const frontRaw = hasCustomFront ? note.ankiCard!.front : defaultFront;
    const backRaw = hasCustomBack ? note.ankiCard!.back : note.comment;

    const front = escapeAnkiTsvField(frontRaw);
    const back = escapeAnkiTsvField(backRaw);
    const tags = formatAnkiTags(note.tags);

    rows.push(`${front}\t${back}\t${tags}`);
  }

  return rows.join('\n');
}

/**
 * Browser helper to trigger a local file download from generated export text.
 */
export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
