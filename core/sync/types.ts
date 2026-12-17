import type {
  SyncAdapter as BaseSyncAdapter,
  SyncPullResult,
  SyncPushResult,
} from '@/types';

export type { SyncPullResult, SyncPushResult };

/**
 * Extended test-connection result with HTTP status code for friendly diagnostics.
 */
export interface SyncConnectionTestResult {
  ok: boolean;
  message: string;
  statusCode?: number;
}

/**
 * Pluggable sync adapter interface (v1: WebDAVAdapter; extensible to GitHub Gist, S3, etc.).
 * All concrete implementations MUST execute network calls inside `entrypoints/background.ts`.
 */
export interface SyncAdapter extends BaseSyncAdapter {
  testConnection(): Promise<SyncConnectionTestResult>;
}

/**
 * Error class carrying structured HTTP/rate-limit metadata for backoff and user-friendly prompts.
 */
export class SyncRequestError extends Error {
  readonly code:
    | 'AUTH_FAILED'
    | 'NOT_FOUND'
    | 'RATE_LIMITED'
    | 'TIMEOUT'
    | 'NETWORK'
    | 'INVALID_CONFIG'
    | 'HTTP_ERROR';
  readonly statusCode?: number;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: {
      code: SyncRequestError['code'];
      statusCode?: number;
      retryAfterSeconds?: number;
    },
  ) {
    super(message);
    this.name = 'SyncRequestError';
    this.code = options.code;
    this.statusCode = options.statusCode;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
