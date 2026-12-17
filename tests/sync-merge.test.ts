import { describe, expect, it } from 'vitest';
import { mergeTwoWayNotes } from '@/core/sync/merge';
import type { StudyNote } from '@/types';

function makeNote(overrides: Partial<StudyNote> = {}): StudyNote {
  return {
    id: 'note-1',
    url: 'https://docs.example.com/page',
    pageTitle: 'Example Page',
    anchor: {
      quote: 'Local-first sync',
      prefix: 'Testing ',
      suffix: ' merge.',
      startOffset: 8,
    },
    status: 'highlight',
    comment: 'Base comment',
    tags: ['sync'],
    createdAt: 1000,
    updatedAt: 1000,
    deleted: false,
    ...overrides,
  };
}

describe('core/sync/merge (two-way LWW)', () => {
  it('handles first sync when cloud is empty by preserving local notes and marking remote push', () => {
    const local = [
      makeNote({ id: 'l1', updatedAt: 1000 }),
      makeNote({ id: 'l2', status: 'question', updatedAt: 2000 }),
    ];

    const res = mergeTwoWayNotes(local, []);
    expect(res.merged).toHaveLength(2);
    expect(res.localToUpsert).toEqual([]);
    expect(res.shouldPushRemote).toBe(true);
    expect(res.stats).toEqual({
      localOnly: 2,
      remoteOnly: 0,
      updatedLocal: 0,
      updatedRemote: 0,
      unchanged: 0,
    });
  });

  it('handles first sync when local is empty by pulling remote notes without redundant push', () => {
    const remote = [
      makeNote({ id: 'r1', updatedAt: 1000 }),
      makeNote({ id: 'r2', deleted: true, updatedAt: 2000 }),
    ];

    const res = mergeTwoWayNotes([], remote);
    expect(res.merged).toHaveLength(2);
    expect(res.localToUpsert).toHaveLength(2);
    expect(res.shouldPushRemote).toBe(false);
    expect(res.stats.remoteOnly).toBe(2);
  });

  it('resolves concurrent edits on the same note by keeping the newer updatedAt', () => {
    const local = [
      makeNote({ id: 'c-remote-wins', comment: 'local older', updatedAt: 1000 }),
      makeNote({ id: 'c-local-wins', comment: 'local newer', updatedAt: 5000 }),
    ];
    const remote = [
      makeNote({ id: 'c-remote-wins', comment: 'remote newer', updatedAt: 4000 }),
      makeNote({ id: 'c-local-wins', comment: 'remote older', updatedAt: 2000 }),
    ];

    const res = mergeTwoWayNotes(local, remote);
    expect(res.shouldPushRemote).toBe(true);
    expect(res.localToUpsert.map((n) => n.id)).toEqual(['c-remote-wins']);
    expect(res.merged.find((n) => n.id === 'c-remote-wins')?.comment).toBe(
      'remote newer',
    );
    expect(res.merged.find((n) => n.id === 'c-local-wins')?.comment).toBe(
      'local newer',
    );
    expect(res.stats.updatedLocal).toBe(1);
    expect(res.stats.updatedRemote).toBe(1);
  });

  it('propagates soft-delete tombstones accurately when one side edits and the other soft-deletes', () => {
    const local = [
      // Local edited at 2000, remote deleted at 3000 -> tombstone MUST win & propagate locally
      makeNote({ id: 'del-remote-newer', comment: 'edited locally', deleted: false, updatedAt: 2000 }),
      // Local deleted at 4000, remote edited at 2500 -> local tombstone MUST win & push remotely
      makeNote({ id: 'del-local-newer', deleted: true, updatedAt: 4000 }),
      // Remote deleted at 2000, local restored & edited at 5000 -> newer local edit wins
      makeNote({ id: 'edit-newer-than-del', comment: 'restored', deleted: false, updatedAt: 5000 }),
      // Exact timestamp tie: tombstone wins deterministically
      makeNote({ id: 'tie-del', deleted: false, updatedAt: 6000 }),
    ];

    const remote = [
      makeNote({ id: 'del-remote-newer', deleted: true, updatedAt: 3000 }),
      makeNote({ id: 'del-local-newer', comment: 'edited remotely', deleted: false, updatedAt: 2500 }),
      makeNote({ id: 'edit-newer-than-del', deleted: true, updatedAt: 2000 }),
      makeNote({ id: 'tie-del', deleted: true, updatedAt: 6000 }),
    ];

    const res = mergeTwoWayNotes(local, remote);
    const byId = new Map(res.merged.map((n) => [n.id, n]));

    expect(byId.get('del-remote-newer')?.deleted).toBe(true);
    expect(byId.get('del-local-newer')?.deleted).toBe(true);
    expect(byId.get('edit-newer-than-del')?.deleted).toBe(false);
    expect(byId.get('edit-newer-than-del')?.comment).toBe('restored');
    expect(byId.get('tie-del')?.deleted).toBe(true);

    expect(res.localToUpsert.map((n) => n.id).sort()).toEqual([
      'del-remote-newer',
      'tie-del',
    ]);
    expect(res.shouldPushRemote).toBe(true);
  });

  it('is completely idempotent when both sides are already synchronized', () => {
    const synced = [
      makeNote({ id: 'a', updatedAt: 1000 }),
      makeNote({ id: 'b', deleted: true, updatedAt: 2000 }),
    ];

    const res = mergeTwoWayNotes(synced, synced);
    expect(res.localToUpsert).toEqual([]);
    expect(res.shouldPushRemote).toBe(false);
    expect(res.stats.unchanged).toBe(2);
  });
});
