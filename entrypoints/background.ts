import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import type {
  BackgroundRequest,
  BackgroundResponse,
  PingResponseData,
} from '@/types';

/**
 * M0 minimal background entrypoint skeleton.
 * WebDAV sync proxy (M5) and BYOK AI proxy (M6) will be wired here in later milestones.
 */
export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    (
      message: BackgroundRequest,
      _sender,
      sendResponse: (response: BackgroundResponse<PingResponseData>) => void,
    ) => {
      if (message?.type === 'PING') {
        sendResponse({
          ok: true,
          data: {
            status: 'ready',
            timestamp: Date.now(),
          },
        });
        return true;
      }

      return false;
    },
  );
});
