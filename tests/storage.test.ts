import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  createNoteStorage,
  type StorageAreaLike,
} from '@/core/storage';
import { STORAGE_KEYS } from '@/types';

describe('core/storage', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('creates, queries by normalized URL, updates, soft-deletes, and restores notes', async () => {
    let clock = 1_700_000_000_000;
    const repo = createNoteStorage(
      fakeBrowser.storage.local as unknown as StorageAreaLike,
      () => (clock += 100),
    );

    const created = await repo.createNote({
      url: 'https://vitepress.dev/guide/routing/?utm_source=newsletter#intro',
      pageTitle: 'Routing | VitePress',
      anchor: {
        quote: 'file-based routing',
        prefix: 'VitePress uses ',
        suffix: ' to map markdown files.',
        startOffset: 15,
      },
      tags: [' vitepress ', 'routing', 'vitepress', ''],
      comment: 'Initial reading note',
    });

    expect(created.url).toBe('https://vitepress.dev/guide/routing');
    expect(created.status).toBe('highlight');
    expect(created.tags).toEqual(['vitepress', 'routing']);
    expect(created.deleted).toBe(false);

    // Query with different tracking params & hash hits the same normalized URL bucket
    const fetched = await repo.getNotesByUrl(
      'https://vitepress.dev/guide/routing?spm=123#bottom',
    );
    expect(fetched).toHaveLength(1);
    expect(fetched[0]?.id).toBe(created.id);

    // Update status + comment + ankiCard
    const updated = await repo.updateNote(created.id, {
      status: 'question',
      comment: 'How does dynamic route matching work?',
      ankiCard: {
        front: 'How does VitePress map routes?',
        back: 'File-based routing from markdown files.',
      },
    });
    expect(updated?.status).toBe('question');
    expect(updated?.ankiCard?.front).toContain('VitePress');
    expect(updated!.updatedAt).toBeGreaterThan(created.updatedAt);

    // Clear ankiCard explicitly
    const cleared = await repo.updateNote(created.id, { ankiCard: null });
    expect(cleared?.ankiCard).toBeUndefined();

    // Soft delete keeps tombstone and bumps updatedAt
    const deleted = await repo.softDeleteNote(created.id);
    expect(deleted?.deleted).toBe(true);
    expect(deleted!.updatedAt).toBeGreaterThan(cleared!.updatedAt);

    // Default query hides soft-deleted notes, includeDeleted exposes tombstones
    expect(await repo.getNotesByUrl('https://vitepress.dev/guide/routing')).toEqual([]);
    const withTombstones = await repo.getNotesByUrl(
      'https://vitepress.dev/guide/routing',
      { includeDeleted: true },
    );
    expect(withTombstones).toHaveLength(1);
    expect(withTombstones[0]?.deleted).toBe(true);

    // Page index reflects 0 active notes while preserving totalCount = 1
    const pagesAfterDelete = await repo.listPageIndex();
    expect(pagesAfterDelete).toHaveLength(1);
    expect(pagesAfterDelete[0]).toMatchObject({
      url: 'https://vitepress.dev/guide/routing',
      totalCount: 1,
      activeCount: 0,
    });

    // Restore brings the note back
    const restored = await repo.restoreNote(created.id);
    expect(restored?.deleted).toBe(false);
    expect(
      await repo.getNotesByUrl('https://vitepress.dev/guide/routing'),
    ).toHaveLength(1);
  });

  it('performs O(1) on-demand storage reads per page without scanning unrelated pages', async () => {
    const backing = new Map<string, unknown>();
    const spyStorage: StorageAreaLike = {
      get: vi.fn(async (keys) => {
        if (typeof keys === 'string') {
          return backing.has(keys) ? { [keys]: backing.get(keys) } : {};
        }
        if (Array.isArray(keys)) {
          const out: Record<string, unknown> = {};
          for (const k of keys) {
            if (backing.has(k)) out[k] = backing.get(k);
          }
          return out;
        }
        return Object.fromEntries(backing.entries());
      }),
      set: vi.fn(async (items) => {
        for (const [k, v] of Object.entries(items)) {
          backing.set(k, v);
        }
      }),
      remove: vi.fn(async (keys) => {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const k of list) backing.delete(k);
      }),
    };

    const repo = createNoteStorage(spyStorage);
    const noteA = await repo.createNote({
      url: 'https://site-a.example/doc',
      pageTitle: 'Doc A',
      anchor: { quote: 'Alpha', prefix: '', suffix: '' },
    });
    await repo.createNote({
      url: 'https://site-b.example/doc',
      pageTitle: 'Doc B',
      anchor: { quote: 'Beta', prefix: '', suffix: '' },
    });

    vi.mocked(spyStorage.get).mockClear();

    // Opening a page with no notes makes exactly ONE storage.get call
    const emptyResult = await repo.getNotesByUrl('https://never-annotated.example/');
    expect(emptyResult).toEqual([]);
    expect(spyStorage.get).toHaveBeenCalledTimes(1);
    expect(spyStorage.get).toHaveBeenCalledWith(
      `${STORAGE_KEYS.pageNotesPrefix}https://never-annotated.example/`,
    );

    vi.mocked(spyStorage.get).mockClear();

    // Opening site-a reads ONLY site-a's page bucket + site-a's note IDs
    const siteANotes = await repo.getNotesByUrl('https://site-a.example/doc#top');
    expect(siteANotes).toHaveLength(1);
    expect(siteANotes[0]?.id).toBe(noteA.id);
    expect(spyStorage.get).toHaveBeenCalledTimes(2);
    expect(spyStorage.get).toHaveBeenNthCalledWith(
      1,
      `${STORAGE_KEYS.pageNotesPrefix}https://site-a.example/doc`,
    );
    expect(spyStorage.get).toHaveBeenNthCalledWith(2, [
      `${STORAGE_KEYS.notePrefix}${noteA.id}`,
    ]);
  });

  it('persists local-only settings with WebDAV and AI disabled by default', async () => {
    const repo = createNoteStorage(
      fakeBrowser.storage.local as unknown as StorageAreaLike,
    );

    const defaults = await repo.getSettings();
    expect(defaults.ai.enabled).toBe(false);
    expect(defaults.webdav.enabled).toBe(false);
    expect(defaults.theme).toBe('system');

    const saved = await repo.saveSettings({
      theme: 'dark',
      ai: { enabled: true, model: 'deepseek-chat' },
    });
    expect(saved.theme).toBe('dark');
    expect(saved.ai.enabled).toBe(true);
    expect(saved.ai.model).toBe('deepseek-chat');
    expect(saved.webdav.enabled).toBe(false);
  });
});
