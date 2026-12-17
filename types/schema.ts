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

export interface WebDAVConfig {
  enabled: boolean;
  endpoint: string;
  username: string;
  password: string;
  remotePath: string;
}

export interface AIConfig {
  /** 默认关闭（BYOK） */
  enabled: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
}

/**
 * Local-only user settings stored under `wsw:settings`.
 * Credentials MUST NEVER be included in remote sync payloads.
 */
export interface UserSettings {
  theme: ThemePreference;
  webdav: WebDAVConfig;
  ai: AIConfig;
}

export interface SyncState {
  deviceId: string;
  lastSyncAt: number | null;
  cursor?: string;
  pendingDirtyIds: string[];
}

export const STORAGE_KEYS = {
  pageNotesPrefix: 'wsw:page:',
  notePrefix: 'wsw:note:',
  pagesIndex: 'wsw:index:pages',
  settings: 'wsw:settings',
  syncState: 'wsw:sync:state',
} as const;
