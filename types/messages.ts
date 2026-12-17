import type { AIRequest, AIResponse } from './adapters';
import type {
  NoteStatus,
  SyncSnapshotMeta,
  SyncState,
  WebDAVConfig,
} from './schema';

/**
 * Typed runtime messaging contract between Content Script / Popup / Options and `entrypoints/background.ts`.
 * External WebDAV and AI HTTP requests are strictly proxied through background.
 */
export type BackgroundRequest =
  | { type: 'PING' }
  | { type: 'SYNC_TEST_CONNECTION'; config?: WebDAVConfig }
  | { type: 'SYNC_NOW'; force?: boolean }
  | { type: 'SYNC_GET_STATUS' }
  | { type: 'SYNC_ROLLBACK_SNAPSHOT' }
  | { type: 'AI_TEST_CONNECTION' }
  | { type: 'AI_COMPLETE'; payload: AIRequest };

export interface SyncTestResponseData {
  ok: boolean;
  message: string;
  statusCode?: number;
}

export interface SyncNowResponseData {
  state: SyncState;
  snapshot: SyncSnapshotMeta | null;
  addedLocal: number;
  updatedLocal: number;
  pushedRemote: boolean;
  message: string;
}

export interface SyncStatusResponseData {
  state: SyncState;
  snapshot: SyncSnapshotMeta | null;
}

export interface SyncRollbackResponseData {
  restoredCount: number;
  snapshotCreatedAt: number;
  message: string;
}

/**
 * Typed messaging contract between Popup and active tab's Content Script.
 */
export type ContentScriptRequest =
  | { type: 'GET_PAGE_STATE' }
  | { type: 'SET_HIGHLIGHTS_VISIBLE'; visible: boolean }
  | { type: 'TOGGLE_DRAWER'; open?: boolean };

export interface PageStateData {
  url: string;
  pageTitle: string;
  totalActive: number;
  countsByStatus: Record<NoteStatus, number>;
  highlightsVisible: boolean;
  drawerOpen: boolean;
}

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

export interface PingResponseData {
  status: 'ready';
  timestamp: number;
}

export type AICompleteResponseData = AIResponse;
