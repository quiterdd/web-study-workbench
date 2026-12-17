import { browser } from 'wxt/browser';
import {
  STORAGE_KEYS,
  type AIPromptTemplates,
  type AnkiCard,
  type NoteAnchor,
  type NoteStatus,
  type PageIndexEntry,
  type StudyNote,
  type UserSettings,
} from '@/types';
import { DEFAULT_AI_PROMPTS } from './ai/provider';
import { normalizeUrl } from './url';

/**
 * Minimal subset of `chrome.storage.local` / `browser.storage.local`
 * used by the Local-First storage engine, allowing clean unit-test injection.
 */
export interface StorageAreaLike {
  get(
    keys?: string | string[] | Record<string, unknown> | null,
  ): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface CreateNoteInput {
  id?: string;
  url: string;
  pageTitle: string;
  anchor: NoteAnchor;
  status?: NoteStatus;
  comment?: string;
  tags?: string[];
  ankiCard?: AnkiCard;
}

export interface UpdateNoteInput {
  pageTitle?: string;
  anchor?: NoteAnchor;
  status?: NoteStatus;
  comment?: string;
  tags?: string[];
  /** Pass `null` to explicitly clear the Anki card */
  ankiCard?: AnkiCard | null;
  deleted?: boolean;
}

export interface QueryNotesOptions {
  includeDeleted?: boolean;
}

export const DEFAULT_USER_SETTINGS: Readonly<UserSettings> = {
  locale: 'zh-CN',
  theme: 'system',
  webdav: {
    enabled: false,
    endpoint: '',
    username: '',
    password: '',
    remotePath: '/StudyHighlighter/',
    autoSync: false,
  },
  ai: {
    enabled: false,
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    prompts: { ...DEFAULT_AI_PROMPTS },
  },
};

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getNoteStorageKey(id: string): string {
  return `${STORAGE_KEYS.notePrefix}${id}`;
}

function getPageStorageKey(normalizedUrl: string): string {
  return `${STORAGE_KEYS.pageNotesPrefix}${normalizedUrl}`;
}

function sanitizeTags(tags: string[] | undefined): string[] {
  if (!tags) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

function getDefaultStorageArea(): StorageAreaLike {
  return browser.storage.local as unknown as StorageAreaLike;
}

export interface NoteStorageRepository {
  createNote(input: CreateNoteInput): Promise<StudyNote>;
  getNoteById(id: string, options?: QueryNotesOptions): Promise<StudyNote | null>;
  getNotesByUrl(rawUrl: string, options?: QueryNotesOptions): Promise<StudyNote[]>;
  updateNote(id: string, patch: UpdateNoteInput): Promise<StudyNote | null>;
  softDeleteNote(id: string): Promise<StudyNote | null>;
  restoreNote(id: string): Promise<StudyNote | null>;
  listPageIndex(): Promise<PageIndexEntry[]>;
  getAllNotes(options?: QueryNotesOptions): Promise<StudyNote[]>;
  upsertNotes(notes: StudyNote[]): Promise<void>;
  replaceAllNotes(notes: StudyNote[]): Promise<void>;
  getSettings(): Promise<UserSettings>;
  saveSettings(patch: {
    locale?: UserSettings['locale'];
    theme?: UserSettings['theme'];
    webdav?: Partial<UserSettings['webdav']>;
    ai?: Partial<Omit<UserSettings['ai'], 'prompts'>> & {
      prompts?: Partial<AIPromptTemplates>;
    };
  }): Promise<UserSettings>;
}

/**
 * Creates a strongly-typed Local-First storage repository backed by `chrome.storage.local`.
 * Uses normalized-URL bucket keys (`wsw:page:<url>`) + individual note records (`wsw:note:<id>`)
 * so opening any webpage reads only that page's notes on demand.
 */
export function createNoteStorage(
  storageArea: StorageAreaLike = getDefaultStorageArea(),
  now: () => number = () => Date.now(),
): NoteStorageRepository {
  async function readPageNoteIds(normalizedUrl: string): Promise<string[]> {
    const key = getPageStorageKey(normalizedUrl);
    const result = await storageArea.get(key);
    const raw = result[key];
    return Array.isArray(raw)
      ? raw.filter((item): item is string => typeof item === 'string')
      : [];
  }

  async function readPagesIndexMap(): Promise<Record<string, PageIndexEntry>> {
    const result = await storageArea.get(STORAGE_KEYS.pagesIndex);
    const raw = result[STORAGE_KEYS.pagesIndex];
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      return { ...(raw as Record<string, PageIndexEntry>) };
    }
    return {};
  }

  async function readNotesByIds(ids: string[]): Promise<StudyNote[]> {
    if (ids.length === 0) return [];
    const keys = ids.map(getNoteStorageKey);
    const result = await storageArea.get(keys);
    const notes: StudyNote[] = [];
    for (const key of keys) {
      const record = result[key];
      if (record && typeof record === 'object') {
        notes.push(record as StudyNote);
      }
    }
    return notes;
  }

  async function recomputePageIndexEntry(
    normalizedUrl: string,
    noteIds: string[],
    fallbackTitle: string,
    updatedAt: number,
  ): Promise<PageIndexEntry> {
    const notes = await readNotesByIds(noteIds);
    let activeCount = 0;
    let latestTitle = fallbackTitle;
    let latestUpdatedAt = updatedAt;

    for (const note of notes) {
      if (!note.deleted) {
        activeCount += 1;
      }
      if (note.updatedAt >= latestUpdatedAt) {
        latestUpdatedAt = note.updatedAt;
        if (note.pageTitle) {
          latestTitle = note.pageTitle;
        }
      }
    }

    return {
      url: normalizedUrl,
      pageTitle: latestTitle,
      totalCount: notes.length,
      activeCount,
      updatedAt: latestUpdatedAt,
    };
  }

  async function createNote(input: CreateNoteInput): Promise<StudyNote> {
    const normalizedUrl = normalizeUrl(input.url);
    const timestamp = now();
    const id = input.id ?? generateUuidV4();

    const note: StudyNote = {
      id,
      url: normalizedUrl,
      pageTitle: input.pageTitle,
      anchor: { ...input.anchor },
      status: input.status ?? 'highlight',
      comment: input.comment ?? '',
      tags: sanitizeTags(input.tags),
      ...(input.ankiCard ? { ankiCard: { ...input.ankiCard } } : {}),
      createdAt: timestamp,
      updatedAt: timestamp,
      deleted: false,
    };

    const existingIds = await readPageNoteIds(normalizedUrl);
    const nextIds = existingIds.includes(id) ? existingIds : [...existingIds, id];
    const pagesIndex = await readPagesIndexMap();
    const prevEntry = pagesIndex[normalizedUrl];

    pagesIndex[normalizedUrl] = {
      url: normalizedUrl,
      pageTitle: note.pageTitle || prevEntry?.pageTitle || '',
      totalCount: nextIds.length,
      activeCount: (prevEntry?.activeCount ?? 0) + (existingIds.includes(id) ? 0 : 1),
      updatedAt: timestamp,
    };

    await storageArea.set({
      [getNoteStorageKey(id)]: note,
      [getPageStorageKey(normalizedUrl)]: nextIds,
      [STORAGE_KEYS.pagesIndex]: pagesIndex,
    });

    return note;
  }

  async function getNoteById(
    id: string,
    options: QueryNotesOptions = {},
  ): Promise<StudyNote | null> {
    const key = getNoteStorageKey(id);
    const result = await storageArea.get(key);
    const note = result[key] as StudyNote | undefined;
    if (!note) return null;
    if (!options.includeDeleted && note.deleted) return null;
    return note;
  }

  async function getNotesByUrl(
    rawUrl: string,
    options: QueryNotesOptions = {},
  ): Promise<StudyNote[]> {
    const normalizedUrl = normalizeUrl(rawUrl);
    if (!normalizedUrl) return [];

    // Step 1: O(1) lookup of current page's note IDs
    const noteIds = await readPageNoteIds(normalizedUrl);
    if (noteIds.length === 0) {
      return [];
    }

    // Step 2: Single batched lookup of ONLY this page's notes
    const notes = await readNotesByIds(noteIds);
    const filtered = options.includeDeleted
      ? notes
      : notes.filter((note) => !note.deleted);

    return filtered.sort((a, b) => a.createdAt - b.createdAt);
  }

  async function updateNote(
    id: string,
    patch: UpdateNoteInput,
  ): Promise<StudyNote | null> {
    const existing = await getNoteById(id, { includeDeleted: true });
    if (!existing) return null;

    const timestamp = Math.max(now(), existing.updatedAt + 1);
    const updated: StudyNote = {
      ...existing,
      pageTitle: patch.pageTitle !== undefined ? patch.pageTitle : existing.pageTitle,
      anchor: patch.anchor !== undefined ? { ...patch.anchor } : existing.anchor,
      status: patch.status !== undefined ? patch.status : existing.status,
      comment: patch.comment !== undefined ? patch.comment : existing.comment,
      tags: patch.tags !== undefined ? sanitizeTags(patch.tags) : existing.tags,
      deleted: patch.deleted !== undefined ? patch.deleted : existing.deleted,
      updatedAt: timestamp,
    };

    if (patch.ankiCard === null) {
      delete updated.ankiCard;
    } else if (patch.ankiCard !== undefined) {
      updated.ankiCard = { ...patch.ankiCard };
    }

    await storageArea.set({ [getNoteStorageKey(id)]: updated });

    // Keep pages summary index synchronized (activeCount / updatedAt / pageTitle)
    const noteIds = await readPageNoteIds(updated.url);
    const pagesIndex = await readPagesIndexMap();
    pagesIndex[updated.url] = await recomputePageIndexEntry(
      updated.url,
      noteIds,
      updated.pageTitle,
      timestamp,
    );
    await storageArea.set({ [STORAGE_KEYS.pagesIndex]: pagesIndex });

    return updated;
  }

  async function softDeleteNote(id: string): Promise<StudyNote | null> {
    return updateNote(id, { deleted: true });
  }

  async function restoreNote(id: string): Promise<StudyNote | null> {
    return updateNote(id, { deleted: false });
  }

  async function listPageIndex(): Promise<PageIndexEntry[]> {
    const pagesIndex = await readPagesIndexMap();
    return Object.values(pagesIndex).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function getAllNotes(
    options: QueryNotesOptions = {},
  ): Promise<StudyNote[]> {
    const pagesIndex = await readPagesIndexMap();
    const urls = Object.keys(pagesIndex);
    if (urls.length === 0) return [];

    const pageKeys = urls.map(getPageStorageKey);
    const pageBuckets = await storageArea.get(pageKeys);
    const allIds = new Set<string>();
    for (const key of pageKeys) {
      const ids = pageBuckets[key];
      if (Array.isArray(ids)) {
        for (const id of ids) {
          if (typeof id === 'string') {
            allIds.add(id);
          }
        }
      }
    }

    const notes = await readNotesByIds(Array.from(allIds));
    const filtered = options.includeDeleted
      ? notes
      : notes.filter((note) => !note.deleted);
    return filtered.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function upsertNotes(notes: StudyNote[]): Promise<void> {
    if (notes.length === 0) return;

    const payload: Record<string, unknown> = {};
    const idsByUrl = new Map<string, Set<string>>();
    const touchedUrls = new Set<string>();

    for (const rawNote of notes) {
      const normalizedUrl = normalizeUrl(rawNote.url);
      const normalizedNote: StudyNote = {
        ...rawNote,
        url: normalizedUrl,
        tags: sanitizeTags(rawNote.tags),
      };
      payload[getNoteStorageKey(normalizedNote.id)] = normalizedNote;
      touchedUrls.add(normalizedUrl);

      let idSet = idsByUrl.get(normalizedUrl);
      if (!idSet) {
        idSet = new Set<string>();
        idsByUrl.set(normalizedUrl, idSet);
      }
      idSet.add(normalizedNote.id);
    }

    const pagesIndex = await readPagesIndexMap();

    for (const url of touchedUrls) {
      const existingIds = await readPageNoteIds(url);
      const merged = Array.from(new Set([...existingIds, ...(idsByUrl.get(url) ?? [])]));
      payload[getPageStorageKey(url)] = merged;
    }

    await storageArea.set(payload);

    // Recompute summary entries for all touched URLs
    for (const url of touchedUrls) {
      const mergedIds = (payload[getPageStorageKey(url)] as string[]) ?? [];
      pagesIndex[url] = await recomputePageIndexEntry(
        url,
        mergedIds,
        pagesIndex[url]?.pageTitle ?? '',
        now(),
      );
    }
    await storageArea.set({ [STORAGE_KEYS.pagesIndex]: pagesIndex });
  }

  async function replaceAllNotes(notes: StudyNote[]): Promise<void> {
    // Remove all existing note records and page buckets before writing snapshot notes
    const existingPages = await readPagesIndexMap();
    const existingUrls = Object.keys(existingPages);
    const keysToRemove: string[] = [];

    if (existingUrls.length > 0) {
      const pageKeys = existingUrls.map(getPageStorageKey);
      const buckets = await storageArea.get(pageKeys);
      for (const pageKey of pageKeys) {
        keysToRemove.push(pageKey);
        const ids = buckets[pageKey];
        if (Array.isArray(ids)) {
          for (const id of ids) {
            if (typeof id === 'string') {
              keysToRemove.push(getNoteStorageKey(id));
            }
          }
        }
      }
    }

    if (keysToRemove.length > 0) {
      await storageArea.remove(Array.from(new Set(keysToRemove)));
    }
    await storageArea.set({ [STORAGE_KEYS.pagesIndex]: {} });

    if (notes.length > 0) {
      await upsertNotes(notes);
    }
  }

  async function getSettings(): Promise<UserSettings> {
    const result = await storageArea.get(STORAGE_KEYS.settings);
    const saved = result[STORAGE_KEYS.settings] as Partial<UserSettings> | undefined;
    return {
      locale: saved?.locale === 'en' ? 'en' : 'zh-CN',
      theme: saved?.theme ?? DEFAULT_USER_SETTINGS.theme,
      webdav: {
        ...DEFAULT_USER_SETTINGS.webdav,
        ...(saved?.webdav ?? {}),
      },
      ai: {
        ...DEFAULT_USER_SETTINGS.ai,
        ...(saved?.ai ?? {}),
        prompts: {
          ...DEFAULT_AI_PROMPTS,
          ...(saved?.ai?.prompts ?? {}),
        },
      },
    };
  }

  async function saveSettings(patch: {
    locale?: UserSettings['locale'];
    theme?: UserSettings['theme'];
    webdav?: Partial<UserSettings['webdav']>;
    ai?: Partial<Omit<UserSettings['ai'], 'prompts'>> & {
      prompts?: Partial<AIPromptTemplates>;
    };
  }): Promise<UserSettings> {
    const current = await getSettings();
    const next: UserSettings = {
      locale: patch.locale ?? current.locale,
      theme: patch.theme ?? current.theme,
      webdav: {
        ...current.webdav,
        ...(patch.webdav ?? {}),
      },
      ai: {
        ...current.ai,
        ...(patch.ai ?? {}),
        prompts: {
          ...current.ai.prompts,
          ...(patch.ai?.prompts ?? {}),
        },
      },
    };
    await storageArea.set({ [STORAGE_KEYS.settings]: next });
    return next;
  }

  return {
    createNote,
    getNoteById,
    getNotesByUrl,
    updateNote,
    softDeleteNote,
    restoreNote,
    listPageIndex,
    getAllNotes,
    upsertNotes,
    replaceAllNotes,
    getSettings,
    saveSettings,
  };
}

/**
 * Default singleton repository bound to `browser.storage.local` (`chrome.storage.local`).
 */
export const noteStorage: NoteStorageRepository = createNoteStorage();
