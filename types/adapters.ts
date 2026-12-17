import type { StudyNote } from './schema';

/**
 * Sync layer abstraction (v1 implementation: WebDAVAdapter in M5).
 * All network operations MUST execute inside `entrypoints/background.ts`.
 */
export interface SyncPullResult {
  notes: StudyNote[];
  cursor?: string;
  syncedAt: number;
}

export interface SyncPushResult {
  pushedCount: number;
  cursor?: string;
  syncedAt: number;
}

export interface SyncAdapter {
  readonly id: string;
  readonly displayName: string;
  testConnection(): Promise<{ ok: boolean; message?: string }>;
  pull(cursor?: string): Promise<SyncPullResult>;
  push(notes: StudyNote[], cursor?: string): Promise<SyncPushResult>;
}

/**
 * AI tutor abstraction (OpenAI-compatible protocol, disabled by default, BYOK in M6).
 * All network operations MUST execute inside `entrypoints/background.ts`.
 */
export type AITaskKind =
  | 'quick_explain'
  | 'batch_clear'
  | 'generate_anki'
  | 'explain'
  | 'follow_up';

export interface AIBatchQuestionItem {
  index: number;
  quote: string;
  context?: string;
  comment?: string;
}

export interface AIRequest {
  task: AITaskKind;
  quote: string;
  context?: string;
  comment?: string;
  userPrompt?: string;
  pageTitle?: string;
  questions?: AIBatchQuestionItem[];
}

export interface AIResponse {
  content: string;
  suggestedAnkiCard?: {
    front: string;
    back: string;
  };
  model?: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface AIProvider {
  readonly id: string;
  readonly displayName: string;
  testConnection(): Promise<{ ok: boolean; message?: string }>;
  complete(request: AIRequest): Promise<AIResponse>;
}
