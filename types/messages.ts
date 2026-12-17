import type { AIRequest, AIResponse } from './adapters';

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

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: string };

export interface PingResponseData {
  status: 'ready';
  timestamp: number;
}

export type AICompleteResponseData = AIResponse;
