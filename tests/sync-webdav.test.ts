import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createNoteStorage, type StorageAreaLike } from '@/core/storage';
import {
  SyncRequestError,
  WebDAVAdapter,
  createSyncEngine,
  encodeBasicAuth,
  resolveWebDAVPaths,
  type SyncAdapter,
} from '@/core/sync';
import type { StudyNote, WebDAVConfig } from '@/types';

const BASE_WEBDAV_CONFIG: WebDAVConfig = {
  enabled: true,
  endpoint: 'https://dav.jianguoyun.com/dav/',
  username: 'study@example.com',
  password: 'app-password-123',
  remotePath: '/StudyHighlighter/',
  autoSync: false,
};

describe('core/sync/webdav & engine', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  it('encodes UTF-8 Basic Auth headers and resolves WebDAV directory/file URLs cleanly', () => {
    expect(encodeBasicAuth('user', 'pass')).toBe('Basic dXNlcjpwYXNz');
    // UTF-8 safe (non-ASCII characters do not throw)
    expect(encodeBasicAuth('学习者', '密码123')).toMatch(/^Basic /);

    const paths = resolveWebDAVPaths({
      endpoint: 'https://dav.jianguoyun.com/dav///',
      remotePath: '/StudyHighlighter/notes.json',
    });
    expect(paths.displayDir).toBe('/StudyHighlighter/');
    expect(paths.remoteDirUrl).toBe(
      'https://dav.jianguoyun.com/dav/StudyHighlighter/',
    );
    expect(paths.remoteFileUrl).toBe(
      'https://dav.jianguoyun.com/dav/StudyHighlighter/notes.json',
    );
  });

  it('returns friendly Chinese diagnostics on 401, 404, 429, timeout, and 207 success in testConnection', async () => {
    const adapter401 = new WebDAVAdapter(BASE_WEBDAV_CONFIG, {
      fetchImpl: vi.fn(async () => new Response('', { status: 401 })),
    });
    const res401 = await adapter401.testConnection();
    expect(res401.ok).toBe(false);
    expect(res401.statusCode).toBe(401);
    expect(res401.message).toContain('应用密码');

    const adapter404 = new WebDAVAdapter(BASE_WEBDAV_CONFIG, {
      fetchImpl: vi.fn(async () => new Response('', { status: 404 })),
    });
    const res404 = await adapter404.testConnection();
    expect(res404.ok).toBe(false);
    expect(res404.statusCode).toBe(404);
    expect(res404.message).toContain('404');

    const adapter429 = new WebDAVAdapter(BASE_WEBDAV_CONFIG, {
      fetchImpl: vi.fn(
        async () =>
          new Response('', { status: 429, headers: { 'Retry-After': '45' } }),
      ),
    });
    const res429 = await adapter429.testConnection();
    expect(res429.ok).toBe(false);
    expect(res429.statusCode).toBe(429);
    expect(res429.message).toContain('45');

    const adapterTimeout = new WebDAVAdapter(BASE_WEBDAV_CONFIG, {
      fetchImpl: vi.fn(async () => {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }),
    });
    const resTimeout = await adapterTimeout.testConnection();
    expect(resTimeout.ok).toBe(false);
    expect(resTimeout.message).toContain('超时');

    // 207 base endpoint + 404 dedicated folder => ok: true with auto-create hint
    const fetchOk = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('', { status: 207 }))
      .mockResolvedValueOnce(new Response('', { status: 404 }));
    const adapterOk = new WebDAVAdapter(BASE_WEBDAV_CONFIG, {
      fetchImpl: fetchOk,
    });
    const resOk = await adapterOk.testConnection();
    expect(resOk.ok).toBe(true);
    expect(resOk.message).toContain('/StudyHighlighter/');
  });

  it('auto-creates remote directory via MKCOL before PUT and never uploads credentials', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const mockFetch: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      calls.push({
        url,
        method,
        body: typeof init?.body === 'string' ? init.body : undefined,
      });

      if (method === 'GET') {
        return new Response('', { status: 404 });
      }
      if (method === 'MKCOL') {
        return new Response('', { status: 201 });
      }
      return new Response('', { status: 201, headers: { ETag: '"v1"' } });
    });

    const adapter = new WebDAVAdapter(BASE_WEBDAV_CONFIG, {
      fetchImpl: mockFetch,
    });

    const pulled = await adapter.pull();
    expect(pulled.notes).toEqual([]);

    const note: StudyNote = {
      id: 'n1',
      url: 'https://example.com/article',
      pageTitle: 'Article',
      anchor: { quote: 'Hello', prefix: '', suffix: '' },
      status: 'highlight',
      comment: '',
      tags: [],
      createdAt: 1000,
      updatedAt: 1000,
      deleted: false,
    };

    const pushRes = await adapter.push([note]);
    expect(pushRes.pushedCount).toBe(1);
    expect(calls.map((c) => c.method)).toEqual(['GET', 'MKCOL', 'PUT']);
    expect(calls[1]?.url).toBe('https://dav.jianguoyun.com/dav/StudyHighlighter/');
    expect(calls[2]?.url).toBe(
      'https://dav.jianguoyun.com/dav/StudyHighlighter/notes.json',
    );
    // Strict security check: credentials MUST NEVER appear in uploaded payload
    expect(calls[2]?.body).not.toContain('app-password-123');
    expect(calls[2]?.body).not.toContain('study@example.com');
  });

  it('saves pre-sync local snapshot before overwriting local data and supports one-click rollback', async () => {
    const storageArea = fakeBrowser.storage.local as unknown as StorageAreaLike;
    let clock = 10_000;
    const noteRepo = createNoteStorage(storageArea, () => (clock += 100));

    await noteRepo.saveSettings({ webdav: BASE_WEBDAV_CONFIG });
    const localNote = await noteRepo.createNote({
      id: 'local-1',
      url: 'https://example.com/a',
      pageTitle: 'Local Doc',
      anchor: { quote: 'Original local quote', prefix: '', suffix: '' },
      comment: 'Before sync',
    });

    const remoteNotes: StudyNote[] = [
      {
        ...localNote,
        comment: 'Overwritten from remote',
        updatedAt: localNote.updatedAt + 5000,
      },
      {
        id: 'remote-2',
        url: 'https://example.com/b',
        pageTitle: 'Remote Doc',
        anchor: { quote: 'Remote quote', prefix: '', suffix: '' },
        status: 'question',
        comment: 'From phone',
        tags: ['mobile'],
        createdAt: 20_000,
        updatedAt: 20_000,
        deleted: false,
      },
    ];

    const fakeAdapter: SyncAdapter = {
      id: 'webdav',
      displayName: 'WebDAV',
      testConnection: async () => ({ ok: true, message: 'ok' }),
      pull: async () => ({ notes: remoteNotes, syncedAt: clock }),
      push: async (notes) => ({ pushedCount: notes.length, syncedAt: clock }),
    };

    const engine = createSyncEngine({
      storageArea,
      noteRepo,
      createAdapter: () => fakeAdapter,
      now: () => (clock += 100),
    });

    const syncResult = await engine.syncNow({ force: true });
    expect(syncResult.addedLocal).toBe(1);
    expect(syncResult.updatedLocal).toBe(1);
    expect(syncResult.snapshot).not.toBeNull();
    expect(syncResult.snapshot?.noteCount).toBe(1);

    // Local now reflects merged remote changes
    expect((await noteRepo.getAllNotes()).length).toBe(2);
    expect((await noteRepo.getNoteById('local-1'))?.comment).toBe(
      'Overwritten from remote',
    );

    // One-click rollback restores exact pre-sync local data
    const rollbackRes = await engine.rollbackToLastSnapshot();
    expect(rollbackRes.restoredCount).toBe(1);
    const afterRollback = await noteRepo.getAllNotes();
    expect(afterRollback).toHaveLength(1);
    expect(afterRollback[0]?.id).toBe('local-1');
    expect(afterRollback[0]?.comment).toBe('Before sync');
  });

  it('applies exponential backoff on 429 Too Many Requests and skips auto-sync during cooldown', async () => {
    const storageArea = fakeBrowser.storage.local as unknown as StorageAreaLike;
    let currentTime = 1_000_000;
    const noteRepo = createNoteStorage(storageArea, () => currentTime);
    await noteRepo.saveSettings({ webdav: BASE_WEBDAV_CONFIG });

    const pullSpy = vi.fn(async () => {
      throw new SyncRequestError('Rate limited', {
        code: 'RATE_LIMITED',
        statusCode: 429,
        retryAfterSeconds: 40,
      });
    });

    const engine = createSyncEngine({
      storageArea,
      noteRepo,
      createAdapter: () => ({
        id: 'webdav',
        displayName: 'WebDAV',
        testConnection: async () => ({ ok: false, message: '429', statusCode: 429 }),
        pull: pullSpy,
        push: async () => ({ pushedCount: 0, syncedAt: currentTime }),
      }),
      now: () => currentTime,
    });

    await expect(engine.syncNow({ force: true })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
    expect(pullSpy).toHaveBeenCalledTimes(1);

    const state = await engine.getSyncState();
    expect(state.status).toBe('rate_limited');
    expect(state.backoffUntil).toBe(currentTime + 40_000);

    // Non-forced auto-sync 10s later does NOT hit network
    currentTime += 10_000;
    const skipped = await engine.syncNow({ force: false });
    expect(pullSpy).toHaveBeenCalledTimes(1);
    expect(skipped.message).toContain('退避');
  });
});
