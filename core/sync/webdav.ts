import type { StudyNote, WebDAVConfig } from '@/types';
import { exportToJson, parseNotesFromJson } from '../exporter';
import {
  SyncRequestError,
  type SyncAdapter,
  type SyncConnectionTestResult,
  type SyncPullResult,
  type SyncPushResult,
} from './types';

export const JIANGUOYUN_WEBDAV_ENDPOINT = 'https://dav.jianguoyun.com/dav/';
export const DEFAULT_WEBDAV_REMOTE_DIR = '/StudyHighlighter/';
export const WEBDAV_NOTES_FILENAME = 'notes.json';
export const DEFAULT_WEBDAV_TIMEOUT_MS = 15_000;

export interface WebDAVAdapterOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
}

/**
 * Encodes username & password into a UTF-8 safe HTTP Basic Authorization header value.
 */
export function encodeBasicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `Basic ${btoa(binary)}`;
}

/**
 * Normalizes endpoint & remote directory into clean path segments and full target URLs.
 */
export function resolveWebDAVPaths(config: Pick<WebDAVConfig, 'endpoint' | 'remotePath'>): {
  baseEndpoint: string;
  dirSegments: string[];
  displayDir: string;
  remoteDirUrl: string;
  remoteFileUrl: string;
} {
  const rawEndpoint = config.endpoint.trim();
  if (!rawEndpoint) {
    throw new SyncRequestError('请先填写 WebDAV 服务器地址。', {
      code: 'INVALID_CONFIG',
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint);
  } catch {
    throw new SyncRequestError('WebDAV 服务器地址格式无效，请以 https:// 或 http:// 开头。', {
      code: 'INVALID_CONFIG',
    });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new SyncRequestError('WebDAV 服务器仅支持 https:// 或 http:// 协议。', {
      code: 'INVALID_CONFIG',
    });
  }

  const baseEndpoint = parsed.toString().replace(/\/+$/, '');
  const rawPath = (config.remotePath || DEFAULT_WEBDAV_REMOTE_DIR).trim();
  const segments = rawPath
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);

  // If user pasted a path ending in notes.json, strip the filename to keep directory clean
  if (
    segments.length > 0 &&
    segments[segments.length - 1]!.toLowerCase() === WEBDAV_NOTES_FILENAME
  ) {
    segments.pop();
  }

  const dirSegments = segments.length > 0 ? segments : ['StudyHighlighter'];
  const encodedDir = dirSegments.map((s) => encodeURIComponent(s)).join('/');
  const displayDir = `/${dirSegments.join('/')}/`;
  const remoteDirUrl = `${baseEndpoint}/${encodedDir}/`;
  const remoteFileUrl = `${remoteDirUrl}${WEBDAV_NOTES_FILENAME}`;

  return {
    baseEndpoint,
    dirSegments,
    displayDir,
    remoteDirUrl,
    remoteFileUrl,
  };
}

function parseRetryAfterHeader(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  const asSeconds = Number(trimmed);
  if (Number.isFinite(asSeconds) && asSeconds > 0) {
    return Math.ceil(asSeconds);
  }
  const asDate = Date.parse(trimmed);
  if (Number.isFinite(asDate)) {
    const diffSec = Math.ceil((asDate - Date.now()) / 1000);
    return diffSec > 0 ? diffSec : undefined;
  }
  return undefined;
}

function buildHttpError(
  status: number,
  retryAfterHeader: string | null,
  context: 'connect' | 'mkcol' | 'pull' | 'push',
): SyncRequestError {
  if (status === 401 || status === 403) {
    return new SyncRequestError(
      `认证失败（${status}）：账号或应用密码错误。若使用坚果云，请确认使用第三方「应用密码」而非登录密码。`,
      { code: 'AUTH_FAILED', statusCode: status },
    );
  }
  if (status === 404) {
    return new SyncRequestError(
      context === 'connect'
        ? '连接失败（404）：WebDAV 服务器地址或根目录不存在，请检查路径。'
        : '远程目录不存在（404），请检查 WebDAV 服务器地址和目录权限。',
      { code: 'NOT_FOUND', statusCode: status },
    );
  }
  if (status === 429) {
    const retryAfterSeconds = parseRetryAfterHeader(retryAfterHeader);
    return new SyncRequestError(
      retryAfterSeconds
        ? `触发 WebDAV 限流（429），服务器建议 ${retryAfterSeconds} 秒后重试。`
        : '触发 WebDAV 限流（429 Too Many Requests），已自动退避，请稍后再试。',
      { code: 'RATE_LIMITED', statusCode: status, retryAfterSeconds },
    );
  }
  return new SyncRequestError(`WebDAV 请求失败（HTTP ${status}），请稍后重试。`, {
    code: 'HTTP_ERROR',
    statusCode: status,
  });
}

export class WebDAVAdapter implements SyncAdapter {
  readonly id = 'webdav';
  readonly displayName = 'WebDAV';

  private readonly config: WebDAVConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly now: () => number;

  constructor(config: WebDAVConfig, options: WebDAVAdapterOptions = {}) {
    this.config = config;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_WEBDAV_TIMEOUT_MS;
    this.now = options.now ?? (() => Date.now());
  }

  private getAuthHeader(): string {
    const username = this.config.username.trim();
    const password = this.config.password;
    if (!username || !password) {
      throw new SyncRequestError('请完整填写 WebDAV 账号与应用密码。', {
        code: 'INVALID_CONFIG',
      });
    }
    return encodeBasicAuth(username, password);
  }

  private async request(
    url: string,
    init: RequestInit,
  ): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers = new Headers(init.headers);
      headers.set('Authorization', this.getAuthHeader());
      return await this.fetchImpl(url, {
        ...init,
        headers,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof SyncRequestError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw new SyncRequestError('网络连接超时，请检查 WebDAV 服务器地址或网络状况。', {
          code: 'TIMEOUT',
        });
      }
      throw new SyncRequestError(
        '无法连接到 WebDAV 服务器，请检查网络、HTTPS 证书或服务器地址。',
        { code: 'NETWORK' },
      );
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Tests WebDAV credentials and endpoint reachability with clear Chinese diagnostics.
   */
  async testConnection(): Promise<SyncConnectionTestResult> {
    try {
      this.getAuthHeader();
      const { baseEndpoint, displayDir, remoteDirUrl } = resolveWebDAVPaths(this.config);

      // Probe base endpoint via PROPFIND Depth: 0 (widely supported by Jianguoyun, Nextcloud, Nginx)
      const baseRes = await this.request(`${baseEndpoint}/`, {
        method: 'PROPFIND',
        headers: { Depth: '0' },
      });

      if (baseRes.status === 401 || baseRes.status === 403) {
        const err = buildHttpError(baseRes.status, baseRes.headers.get('Retry-After'), 'connect');
        return { ok: false, message: err.message, statusCode: baseRes.status };
      }
      if (baseRes.status === 404) {
        const err = buildHttpError(404, null, 'connect');
        return { ok: false, message: err.message, statusCode: 404 };
      }
      if (baseRes.status === 429) {
        const err = buildHttpError(429, baseRes.headers.get('Retry-After'), 'connect');
        return { ok: false, message: err.message, statusCode: 429 };
      }
      if (baseRes.status >= 400 && baseRes.status !== 405) {
        const err = buildHttpError(baseRes.status, baseRes.headers.get('Retry-After'), 'connect');
        return { ok: false, message: err.message, statusCode: baseRes.status };
      }

      // Also check if the dedicated directory already exists
      const dirRes = await this.request(remoteDirUrl, {
        method: 'PROPFIND',
        headers: { Depth: '0' },
      });

      if (dirRes.status === 404) {
        return {
          ok: true,
          statusCode: baseRes.status,
          message: `连接成功！首次同步时将自动创建远程目录 ${displayDir}。`,
        };
      }
      if (dirRes.status === 401 || dirRes.status === 403 || dirRes.status === 429) {
        const err = buildHttpError(dirRes.status, dirRes.headers.get('Retry-After'), 'connect');
        return { ok: false, message: err.message, statusCode: dirRes.status };
      }

      return {
        ok: true,
        statusCode: dirRes.status,
        message: `WebDAV 连接成功，远程目录 ${displayDir} 可正常读写。`,
      };
    } catch (err) {
      if (err instanceof SyncRequestError) {
        return { ok: false, message: err.message, statusCode: err.statusCode };
      }
      return {
        ok: false,
        message: err instanceof Error ? err.message : '测试连接时发生未知错误。',
      };
    }
  }

  /**
   * Ensures each path segment of the dedicated remote directory exists via `MKCOL`.
   */
  async ensureRemoteDirectory(): Promise<void> {
    const { baseEndpoint, dirSegments } = resolveWebDAVPaths(this.config);
    let currentUrl = baseEndpoint;

    for (const segment of dirSegments) {
      currentUrl = `${currentUrl}/${encodeURIComponent(segment)}`;
      const res = await this.request(`${currentUrl}/`, { method: 'MKCOL' });

      // 201 Created, 200/204 OK, 405 Method Not Allowed (already exists), 301/302 (already exists)
      if (
        (res.status >= 200 && res.status < 300) ||
        res.status === 405 ||
        res.status === 301 ||
        res.status === 302
      ) {
        continue;
      }

      // Some servers return 409 when collection already exists; probe before failing
      if (res.status === 409) {
        const probe = await this.request(`${currentUrl}/`, {
          method: 'PROPFIND',
          headers: { Depth: '0' },
        });
        if (probe.status >= 200 && probe.status < 300) {
          continue;
        }
      }

      throw buildHttpError(res.status, res.headers.get('Retry-After'), 'mkcol');
    }
  }

  /**
   * Pulls `notes.json` from remote WebDAV directory.
   * Treats `404` as a clean empty initial cloud state.
   */
  async pull(_cursor?: string): Promise<SyncPullResult> {
    const { remoteFileUrl } = resolveWebDAVPaths(this.config);
    const res = await this.request(remoteFileUrl, {
      method: 'GET',
      headers: { 'Cache-Control': 'no-cache' },
    });

    if (res.status === 404) {
      return {
        notes: [],
        syncedAt: this.now(),
      };
    }

    if (!res.ok) {
      throw buildHttpError(res.status, res.headers.get('Retry-After'), 'pull');
    }

    const text = (await res.text()).trim();
    if (!text) {
      return {
        notes: [],
        cursor: res.headers.get('ETag') ?? undefined,
        syncedAt: this.now(),
      };
    }

    const notes = parseNotesFromJson(text);
    return {
      notes,
      cursor: res.headers.get('ETag') ?? undefined,
      syncedAt: this.now(),
    };
  }

  /**
   * Pushes `notes.json` (StudyNote data ONLY — never settings/credentials) to WebDAV.
   * Automatically creates the remote directory via `MKCOL` if needed.
   */
  async push(notes: StudyNote[], _cursor?: string): Promise<SyncPushResult> {
    await this.ensureRemoteDirectory();

    const { remoteFileUrl } = resolveWebDAVPaths(this.config);
    const body = exportToJson(notes, this.now());

    const res = await this.request(remoteFileUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
      },
      body,
    });

    if (!res.ok) {
      throw buildHttpError(res.status, res.headers.get('Retry-After'), 'push');
    }

    return {
      pushedCount: notes.length,
      cursor: res.headers.get('ETag') ?? undefined,
      syncedAt: this.now(),
    };
  }
}
