import { browser } from 'wxt/browser';
import {
  STORAGE_KEYS,
  type StudyNote,
  type SyncNowResponseData,
  type SyncRollbackResponseData,
  type SyncSnapshot,
  type SyncSnapshotMeta,
  type SyncState,
  type WebDAVConfig,
} from '@/types';
import {
  createNoteStorage,
  type NoteStorageRepository,
  type StorageAreaLike,
} from '../storage';
import { mergeTwoWayNotes } from './merge';
import { SyncRequestError, type SyncAdapter } from './types';
import { WebDAVAdapter } from './webdav';

const BASE_RATE_LIMIT_BACKOFF_SECONDS = 30;
const MAX_RATE_LIMIT_BACKOFF_SECONDS = 300;

function generateDeviceId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dev-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function getDefaultStorageArea(): StorageAreaLike {
  return browser.storage.local as unknown as StorageAreaLike;
}

export interface SyncEngineDependencies {
  storageArea?: StorageAreaLike;
  noteRepo?: NoteStorageRepository;
  createAdapter?: (config: WebDAVConfig) => SyncAdapter;
  now?: () => number;
}

export interface SyncEngine {
  getSyncState(): Promise<SyncState>;
  getSnapshotMeta(): Promise<SyncSnapshotMeta | null>;
  testConnection(configOverride?: WebDAVConfig): Promise<{
    ok: boolean;
    message: string;
    statusCode?: number;
  }>;
  syncNow(options?: { force?: boolean }): Promise<SyncNowResponseData>;
  rollbackToLastSnapshot(): Promise<SyncRollbackResponseData>;
}

/**
 * Coordinates Local-First two-way sync:
 * - Preserves a pre-sync local snapshot before overwriting local notes (1-click rollback).
 * - Handles 429 rate-limit exponential backoff gracefully (Jianguoyun-friendly).
 * - Guarantees zero credentials are ever uploaded to cloud storage.
 */
export function createSyncEngine(deps: SyncEngineDependencies = {}): SyncEngine {
  const storageArea = deps.storageArea ?? getDefaultStorageArea();
  const now = deps.now ?? (() => Date.now());
  const noteRepo = deps.noteRepo ?? createNoteStorage(storageArea, now);
  const createAdapter =
    deps.createAdapter ?? ((config: WebDAVConfig) => new WebDAVAdapter(config, { now }));

  let inFlightSync: Promise<SyncNowResponseData> | null = null;

  async function getSyncState(): Promise<SyncState> {
    const raw = (await storageArea.get(STORAGE_KEYS.syncState))[
      STORAGE_KEYS.syncState
    ] as Partial<SyncState> | undefined;

    if (raw && typeof raw.deviceId === 'string') {
      return {
        deviceId: raw.deviceId,
        status: raw.status ?? 'idle',
        lastSyncAt: typeof raw.lastSyncAt === 'number' ? raw.lastSyncAt : null,
        lastMessage: raw.lastMessage,
        cursor: raw.cursor,
        pendingDirtyIds: Array.isArray(raw.pendingDirtyIds) ? raw.pendingDirtyIds : [],
        backoffUntil: raw.backoffUntil,
        consecutiveRateLimits: raw.consecutiveRateLimits ?? 0,
      };
    }

    const initial: SyncState = {
      deviceId: generateDeviceId(),
      status: 'idle',
      lastSyncAt: null,
      pendingDirtyIds: [],
      consecutiveRateLimits: 0,
    };
    await storageArea.set({ [STORAGE_KEYS.syncState]: initial });
    return initial;
  }

  async function saveSyncState(state: SyncState): Promise<SyncState> {
    await storageArea.set({ [STORAGE_KEYS.syncState]: state });
    return state;
  }

  async function readSnapshot(): Promise<SyncSnapshot | null> {
    const raw = (await storageArea.get(STORAGE_KEYS.syncSnapshot))[
      STORAGE_KEYS.syncSnapshot
    ] as SyncSnapshot | undefined;

    if (raw && Array.isArray(raw.notes) && typeof raw.createdAt === 'number') {
      return raw;
    }
    return null;
  }

  async function getSnapshotMeta(): Promise<SyncSnapshotMeta | null> {
    const snap = await readSnapshot();
    if (!snap) return null;
    return {
      createdAt: snap.createdAt,
      noteCount: snap.noteCount,
    };
  }

  async function savePreSyncSnapshot(notes: StudyNote[]): Promise<SyncSnapshotMeta> {
    const activeCount = notes.filter((n) => !n.deleted).length;
    const snapshot: SyncSnapshot = {
      createdAt: now(),
      noteCount: activeCount,
      notes,
    };
    await storageArea.set({ [STORAGE_KEYS.syncSnapshot]: snapshot });
    return {
      createdAt: snapshot.createdAt,
      noteCount: snapshot.noteCount,
    };
  }

  async function testConnection(configOverride?: WebDAVConfig) {
    const config = configOverride ?? (await noteRepo.getSettings()).webdav;
    const adapter = createAdapter(config);
    return adapter.testConnection();
  }

  async function executeSync(force: boolean): Promise<SyncNowResponseData> {
    const settings = await noteRepo.getSettings();
    const state = await getSyncState();
    const existingSnapshot = await getSnapshotMeta();

    if (!settings.webdav.enabled) {
      throw new SyncRequestError('当前为纯本地模式，请先启用并配置 WebDAV。', {
        code: 'INVALID_CONFIG',
      });
    }

    const currentTime = now();
    if (!force && state.backoffUntil && currentTime < state.backoffUntil) {
      const waitSeconds = Math.ceil((state.backoffUntil - currentTime) / 1000);
      const rateMsg = `WebDAV 处于限流退避期，请 ${waitSeconds} 秒后再自动重试（或点击「立即同步」手动重试）。`;
      const updatedState = await saveSyncState({
        ...state,
        status: 'rate_limited',
        lastMessage: rateMsg,
      });
      return {
        state: updatedState,
        snapshot: existingSnapshot,
        addedLocal: 0,
        updatedLocal: 0,
        pushedRemote: false,
        message: rateMsg,
      };
    }

    await saveSyncState({
      ...state,
      status: 'syncing',
      lastMessage: '正在与 WebDAV 同步…',
    });

    try {
      const adapter = createAdapter(settings.webdav);
      const remotePull = await adapter.pull(state.cursor);
      const localNotes = await noteRepo.getAllNotes({ includeDeleted: true });

      const mergeResult = mergeTwoWayNotes(localNotes, remotePull.notes);

      let latestSnapshot = existingSnapshot;
      if (mergeResult.localToUpsert.length > 0) {
        // Safety anti-loss: capture latest local snapshot BEFORE overwriting local storage
        latestSnapshot = await savePreSyncSnapshot(localNotes);
        await noteRepo.upsertNotes(mergeResult.localToUpsert);
      }

      let pushedRemote = false;
      let nextCursor = remotePull.cursor;
      if (mergeResult.shouldPushRemote) {
        const pushRes = await adapter.push(mergeResult.merged, remotePull.cursor);
        pushedRemote = true;
        nextCursor = pushRes.cursor ?? nextCursor;
      }

      const syncedAt = now();
      const summaryParts: string[] = [];
      if (mergeResult.stats.remoteOnly > 0) {
        summaryParts.push(`拉取新增 ${mergeResult.stats.remoteOnly} 条`);
      }
      if (mergeResult.stats.updatedLocal > 0) {
        summaryParts.push(`更新本地 ${mergeResult.stats.updatedLocal} 条`);
      }
      if (pushedRemote) {
        summaryParts.push(`已推送云端（共 ${mergeResult.merged.filter((n) => !n.deleted).length} 条有效笔记）`);
      }
      const message =
        summaryParts.length > 0
          ? `同步完成：${summaryParts.join('，')}。`
          : '同步完成，本地与云端已是最新状态。';

      const nextState = await saveSyncState({
        ...state,
        status: 'synced',
        lastSyncAt: syncedAt,
        lastMessage: message,
        cursor: nextCursor,
        pendingDirtyIds: [],
        backoffUntil: undefined,
        consecutiveRateLimits: 0,
      });

      return {
        state: nextState,
        snapshot: latestSnapshot,
        addedLocal: mergeResult.stats.remoteOnly,
        updatedLocal: mergeResult.stats.updatedLocal,
        pushedRemote,
        message,
      };
    } catch (err) {
      if (err instanceof SyncRequestError && err.code === 'RATE_LIMITED') {
        const nextCount = (state.consecutiveRateLimits ?? 0) + 1;
        const expBackoff = Math.min(
          MAX_RATE_LIMIT_BACKOFF_SECONDS,
          BASE_RATE_LIMIT_BACKOFF_SECONDS * 2 ** (nextCount - 1),
        );
        const backoffSec = Math.max(err.retryAfterSeconds ?? 0, expBackoff);
        const backoffUntil = now() + backoffSec * 1000;
        const gentleMsg = `云端服务限流（429），已自动退避 ${backoffSec} 秒以保护账号，本地笔记完全安全。`;

        await saveSyncState({
          ...state,
          status: 'rate_limited',
          lastMessage: gentleMsg,
          backoffUntil,
          consecutiveRateLimits: nextCount,
        });

        throw new SyncRequestError(gentleMsg, {
          code: 'RATE_LIMITED',
          statusCode: 429,
          retryAfterSeconds: backoffSec,
        });
      }

      const errorMsg =
        err instanceof Error ? err.message : '同步过程中发生未知错误。';
      await saveSyncState({
        ...state,
        status: 'error',
        lastMessage: errorMsg,
      });
      throw err;
    }
  }

  async function syncNow(options: { force?: boolean } = {}): Promise<SyncNowResponseData> {
    if (inFlightSync) {
      return inFlightSync;
    }
    inFlightSync = executeSync(Boolean(options.force)).finally(() => {
      inFlightSync = null;
    });
    return inFlightSync;
  }

  async function rollbackToLastSnapshot(): Promise<SyncRollbackResponseData> {
    const snapshot = await readSnapshot();
    if (!snapshot) {
      throw new SyncRequestError('当前没有可回滚的同步前快照。', {
        code: 'NOT_FOUND',
      });
    }

    await noteRepo.replaceAllNotes(snapshot.notes);

    const state = await getSyncState();
    await saveSyncState({
      ...state,
      status: 'idle',
      lastMessage: `已回滚至同步前快照（恢复 ${snapshot.noteCount} 条有效笔记）。`,
    });

    return {
      restoredCount: snapshot.noteCount,
      snapshotCreatedAt: snapshot.createdAt,
      message: `已成功回滚至同步前快照，恢复 ${snapshot.noteCount} 条有效笔记。`,
    };
  }

  return {
    getSyncState,
    getSnapshotMeta,
    testConnection,
    syncNow,
    rollbackToLastSnapshot,
  };
}
