import type { AIRequest, AIResponse } from './adapters';
import type { NoteStatus } from './schema';

/**
 * Typed runtime messaging contract between Content Script / Popup and `entrypoints/background.ts`.
 * External WebDAV and AI HTTP requests are strictly proxied through background.
 */
export type BackgroundRequest =
  | { type: 'PING' }
  | { type: 'SYNC_TEST_CONNECTION' }
  | { type: 'SYNC_NOW' }
  | { type: 'AI_TEST_CONNECTION' }
  | { type: 'AI_COMPLETE'; payload: AIRequest };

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
