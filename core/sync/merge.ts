import type { StudyNote } from '@/types';

export interface TwoWayMergeStats {
  /** Notes that existed only on local device (need push to remote) */
  localOnly: number;
  /** Notes that existed only on remote cloud (need write to local) */
  remoteOnly: number;
  /** Existing notes where remote had newer updatedAt (overwrote local) */
  updatedLocal: number;
  /** Existing notes where local had newer updatedAt (need push to remote) */
  updatedRemote: number;
  /** Notes identical on both ends */
  unchanged: number;
}

export interface TwoWayMergeResult {
  /** Complete unified set of notes (including soft-deleted tombstones) */
  merged: StudyNote[];
  /** Subset of notes that must be written/upserted into local storage */
  localToUpsert: StudyNote[];
  /** Whether remote cloud needs a PUT with `merged` */
  shouldPushRemote: boolean;
  stats: TwoWayMergeStats;
}

function notesAreEquivalent(a: StudyNote, b: StudyNote): boolean {
  return (
    a.id === b.id &&
    a.url === b.url &&
    a.pageTitle === b.pageTitle &&
    a.status === b.status &&
    a.comment === b.comment &&
    a.deleted === b.deleted &&
    a.createdAt === b.createdAt &&
    a.updatedAt === b.updatedAt &&
    a.anchor.quote === b.anchor.quote &&
    a.anchor.prefix === b.anchor.prefix &&
    a.anchor.suffix === b.anchor.suffix &&
    a.anchor.startOffset === b.anchor.startOffset &&
    a.tags.length === b.tags.length &&
    a.tags.every((tag, idx) => tag === b.tags[idx]) &&
    a.ankiCard?.front === b.ankiCard?.front &&
    a.ankiCard?.back === b.ankiCard?.back
  );
}

/**
 * Pure two-way LWW (Last-Write-Wins) merge for Local-First sync:
 * - Aligns notes by `id`.
 * - Notes existing only on one side are preserved and propagated to the other side.
 * - Notes existing on both sides keep the version with the newer `updatedAt`.
 * - Correctly propagates `deleted: true` tombstones to prevent resurrecting deleted notes.
 * - On an exact `updatedAt` tie with differing deletion flags, tombstone (`deleted: true`) wins deterministically.
 */
export function mergeTwoWayNotes(
  localNotes: readonly StudyNote[],
  remoteNotes: readonly StudyNote[],
): TwoWayMergeResult {
  const localMap = new Map<string, StudyNote>();
  for (const note of localNotes) {
    const existing = localMap.get(note.id);
    if (!existing || note.updatedAt > existing.updatedAt) {
      localMap.set(note.id, note);
    }
  }

  const remoteMap = new Map<string, StudyNote>();
  for (const note of remoteNotes) {
    const existing = remoteMap.get(note.id);
    if (!existing || note.updatedAt > existing.updatedAt) {
      remoteMap.set(note.id, note);
    }
  }

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const merged: StudyNote[] = [];
  const localToUpsert: StudyNote[] = [];

  const stats: TwoWayMergeStats = {
    localOnly: 0,
    remoteOnly: 0,
    updatedLocal: 0,
    updatedRemote: 0,
    unchanged: 0,
  };

  for (const id of allIds) {
    const local = localMap.get(id);
    const remote = remoteMap.get(id);

    if (local && !remote) {
      merged.push(local);
      stats.localOnly += 1;
      continue;
    }

    if (!local && remote) {
      merged.push(remote);
      localToUpsert.push(remote);
      stats.remoteOnly += 1;
      continue;
    }

    if (local && remote) {
      if (remote.updatedAt > local.updatedAt) {
        merged.push(remote);
        localToUpsert.push(remote);
        stats.updatedLocal += 1;
      } else if (local.updatedAt > remote.updatedAt) {
        merged.push(local);
        stats.updatedRemote += 1;
      } else {
        // Exact timestamp tie: prefer tombstone if one side deleted, else keep local
        if (remote.deleted && !local.deleted) {
          merged.push(remote);
          localToUpsert.push(remote);
          stats.updatedLocal += 1;
        } else if (local.deleted && !remote.deleted) {
          merged.push(local);
          stats.updatedRemote += 1;
        } else if (!notesAreEquivalent(local, remote)) {
          merged.push(local);
          stats.updatedRemote += 1;
        } else {
          merged.push(local);
          stats.unchanged += 1;
        }
      }
    }
  }

  merged.sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));

  const shouldPushRemote =
    stats.localOnly > 0 ||
    stats.updatedRemote > 0 ||
    (remoteNotes.length === 0 && merged.length > 0);

  return {
    merged,
    localToUpsert,
    shouldPushRemote,
    stats,
  };
}
