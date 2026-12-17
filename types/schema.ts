/**
 * Core data structures for Web Study Workbench.
 * Single Source of Truth referenced by docs/SPEC.md.
 */

export type NoteStatus = 'highlight' | 'question' | 'deep_dive' | 'resolved';

export const NOTE_STATUS_VALUES: readonly NoteStatus[] = [
  'highlight',
  'question',
  'deep_dive',
  'resolved',
] as const;

export interface NoteAnchor {
  /** 选中精确文本 */
  quote: string;
  /** 前 32 字符语境 */
  prefix: string;
  /** 后 32 字符语境 */
  suffix: string;
  startOffset?: number;
}

export interface AnkiCard {
  front: string;
  back: string;
}

export interface StudyNote {
  id: string;                // UUID v4
  url: string;               // 标准化 URL
  pageTitle: string;
  anchor: NoteAnchor;
  status: NoteStatus;        // 重点(黄) / 疑问(橙) / 待深挖(蓝) / 已掌握(绿)
  comment: string;
  tags: string[];
  ankiCard?: AnkiCard;
  createdAt: number;
  updatedAt: number;
  deleted: boolean;          // 软删除标记，防止多端同步复活旧数据
}

/**
 * Per-page lightweight summary stored under `wsw:index:pages`
 * so popups/dashboards can list pages without loading every StudyNote.
 */
export interface PageIndexEntry {
  url: string;
  pageTitle: string;
  /** Total notes including tombstones */
  totalCount: number;
  /** Non-deleted active notes */
  activeCount: number;
  updatedAt: number;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export type Locale = 'zh-CN' | 'en';

export interface WebDAVConfig {
  enabled: boolean;
  endpoint: string;
  username: string;
  password: string;
  /** 远程专属目录（如 /StudyHighlighter/），目录下固定保存 notes.json */
  remotePath: string;
  /** 是否开启变更后 15 秒防抖自动同步（默认关闭，保护坚果云限流） */
  autoSync: boolean;
}

export interface AIPromptTemplates {
  /** 【拦路虎】极速快答 */
  quickExplain: string;
  /** 【本页清障】批量解惑 */
  batchClear: string;
  /** 【一键制卡】提炼极简 Anki 正反面 */
  makeAnkiCard: string;
}

export interface AIConfig {
  /** 默认关闭（BYOK） */
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  prompts: AIPromptTemplates;
}

/**
 * Local-only user settings stored under `wsw:settings`.
 * Credentials MUST NEVER be included in remote sync payloads.
 */
export interface UserSettings {
  locale: Locale;
  theme: ThemePreference;
  webdav: WebDAVConfig;
  ai: AIConfig;
}

export type SyncStatusKind =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'error'
  | 'rate_limited';

export interface SyncState {
  deviceId: string;
  status: SyncStatusKind;
  lastSyncAt: number | null;
  lastMessage?: string;
  cursor?: string;
  pendingDirtyIds: string[];
  /** 遇到 429 限流后的退避截止时间戳 */
  backoffUntil?: number;
  consecutiveRateLimits?: number;
}

export interface SyncSnapshot {
  createdAt: number;
  noteCount: number;
  notes: StudyNote[];
}

export interface SyncSnapshotMeta {
  createdAt: number;
  noteCount: number;
}

export const STORAGE_KEYS = {
  pageNotesPrefix: 'wsw:page:',
  notePrefix: 'wsw:note:',
  pagesIndex: 'wsw:index:pages',
  settings: 'wsw:settings',
  syncState: 'wsw:sync:state',
  syncSnapshot: 'wsw:sync:snapshot',
} as const;
