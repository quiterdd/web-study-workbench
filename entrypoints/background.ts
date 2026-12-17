import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import {
  SyncRequestError,
  createSyncEngine,
  noteStorage,
} from '@/core';
import {
  STORAGE_KEYS,
  type BackgroundRequest,
  type BackgroundResponse,
  type PingResponseData,
  type SyncNowResponseData,
  type SyncRollbackResponseData,
  type SyncStatusResponseData,
  type SyncTestResponseData,
} from '@/types';

const AUTO_SYNC_DEBOUNCE_MS = 15_000;

/**
 * Background entrypoint (Service Worker on Chrome MV3, Event Page on Firefox).
 * Strictly proxies all WebDAV network calls (bypassing CORS) and manages 15s debounced auto-sync.
 */
export default defineBackground(() => {
  const syncEngine = createSyncEngine();
  let autoSyncTimer: ReturnType<typeof setTimeout> | null = null;
  let suppressStorageWatcher = false;

  async function runWithSuppressedWatcher<T>(fn: () => Promise<T>): Promise<T> {
    suppressStorageWatcher = true;
    try {
      return await fn();
    } finally {
      // Allow pending storage.onChanged microtasks to settle before re-enabling watcher
      setTimeout(() => {
        suppressStorageWatcher = false;
      }, 150);
    }
  }

  function scheduleDebouncedAutoSync(): void {
    if (autoSyncTimer !== null) {
      clearTimeout(autoSyncTimer);
    }
    autoSyncTimer = setTimeout(() => {
      autoSyncTimer = null;
      void (async () => {
        const settings = await noteStorage.getSettings();
        if (!settings.webdav.enabled || !settings.webdav.autoSync) {
          return;
        }
        try {
          await runWithSuppressedWatcher(() =>
            syncEngine.syncNow({ force: false }),
          );
        } catch {
          // Errors & 429 backoff states are already persisted into SyncState
        }
      })();
    }, AUTO_SYNC_DEBOUNCE_MS);
  }

  // Watch local note changes for optional 15-second debounced auto-sync
  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || suppressStorageWatcher) return;

    const hasNoteMutation = Object.keys(changes).some((key) =>
      key.startsWith(STORAGE_KEYS.notePrefix),
    );
    if (!hasNoteMutation) return;

    void noteStorage.getSettings().then((settings) => {
      if (settings.webdav.enabled && settings.webdav.autoSync) {
        scheduleDebouncedAutoSync();
      }
    });
  });

  // Typed message proxy for Popup, Options, and Content Script
  browser.runtime.onMessage.addListener(
    (
      message: BackgroundRequest,
      _sender,
      sendResponse: (response: BackgroundResponse<unknown>) => void,
    ) => {
      if (!message || typeof message !== 'object' || !('type' in message)) {
        return false;
      }

      if (message.type === 'PING') {
        const payload: BackgroundResponse<PingResponseData> = {
          ok: true,
          data: {
            status: 'ready',
            timestamp: Date.now(),
          },
        };
        sendResponse(payload);
        return true;
      }

      if (message.type === 'SYNC_TEST_CONNECTION') {
        void syncEngine
          .testConnection(message.config)
          .then((result) => {
            const payload: BackgroundResponse<SyncTestResponseData> = {
              ok: true,
              data: result,
            };
            sendResponse(payload);
          })
          .catch((err) => {
            sendResponse({
              ok: false,
              error: err instanceof Error ? err.message : '测试连接失败',
              code: err instanceof SyncRequestError ? err.code : undefined,
            });
          });
        return true;
      }

      if (message.type === 'SYNC_NOW') {
        if (autoSyncTimer !== null) {
          clearTimeout(autoSyncTimer);
          autoSyncTimer = null;
        }
        void runWithSuppressedWatcher(() =>
          syncEngine.syncNow({ force: message.force ?? true }),
        )
          .then((result) => {
            const payload: BackgroundResponse<SyncNowResponseData> = {
              ok: true,
              data: result,
            };
            sendResponse(payload);
          })
          .catch((err) => {
            sendResponse({
              ok: false,
              error: err instanceof Error ? err.message : '同步失败',
              code: err instanceof SyncRequestError ? err.code : undefined,
            });
          });
        return true;
      }

      if (message.type === 'SYNC_GET_STATUS') {
        void Promise.all([
          syncEngine.getSyncState(),
          syncEngine.getSnapshotMeta(),
        ])
          .then(([state, snapshot]) => {
            const payload: BackgroundResponse<SyncStatusResponseData> = {
              ok: true,
              data: { state, snapshot },
            };
            sendResponse(payload);
          })
          .catch((err) => {
            sendResponse({
              ok: false,
              error: err instanceof Error ? err.message : '读取同步状态失败',
            });
          });
        return true;
      }

      if (message.type === 'SYNC_ROLLBACK_SNAPSHOT') {
        void runWithSuppressedWatcher(() => syncEngine.rollbackToLastSnapshot())
          .then((result) => {
            const payload: BackgroundResponse<SyncRollbackResponseData> = {
              ok: true,
              data: result,
            };
            sendResponse(payload);
          })
          .catch((err) => {
            sendResponse({
              ok: false,
              error: err instanceof Error ? err.message : '快照回滚失败',
              code: err instanceof SyncRequestError ? err.code : undefined,
            });
          });
        return true;
      }

      return false;
    },
  );
});
