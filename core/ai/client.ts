import { browser } from 'wxt/browser';
import {
  AI_STREAM_PORT_NAME,
  type AIRequest,
  type AIStreamPortClientMessage,
  type AIStreamPortServerMessage,
  type AnkiCard,
} from '@/types';

export interface StreamAICallbacks {
  onDelta: (delta: string, accumulated: string) => void;
  onDone: (result: { fullText: string; suggestedAnkiCard?: AnkiCard }) => void;
  onError: (errorMessage: string, code?: string) => void;
}

export interface ActiveAIStreamHandle {
  cancel(): void;
}

/**
 * Opens a `browser.runtime.connect` (`chrome.runtime.connect`) long-lived port
 * to `entrypoints/background.ts` to receive SSE AI token deltas without CORS issues.
 */
export function startAIStream(
  payload: AIRequest,
  callbacks: StreamAICallbacks,
): ActiveAIStreamHandle {
  const requestId = `ai-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const port = browser.runtime.connect({ name: AI_STREAM_PORT_NAME });

  let settled = false;
  let accumulated = '';

  const cleanup = () => {
    try {
      port.disconnect();
    } catch {
      // Ignore already disconnected port
    }
  };

  port.onMessage.addListener((raw: unknown) => {
    const msg = raw as AIStreamPortServerMessage | undefined;
    if (!msg || msg.requestId !== requestId || settled) return;

    if (msg.type === 'CHUNK') {
      accumulated += msg.delta;
      callbacks.onDelta(msg.delta, accumulated);
      return;
    }

    if (msg.type === 'DONE') {
      settled = true;
      callbacks.onDone({
        fullText: msg.fullText || accumulated,
        suggestedAnkiCard: msg.suggestedAnkiCard,
      });
      cleanup();
      return;
    }

    if (msg.type === 'ERROR') {
      settled = true;
      callbacks.onError(msg.error, msg.code);
      cleanup();
    }
  });

  port.onDisconnect.addListener(() => {
    if (!settled) {
      settled = true;
      callbacks.onError('与后台 AI 通道断开连接，请重试。', 'DISCONNECTED');
    }
  });

  const startMsg: AIStreamPortClientMessage = {
    type: 'AI_STREAM_START',
    requestId,
    payload,
  };
  port.postMessage(startMsg);

  return {
    cancel() {
      if (settled) return;
      settled = true;
      try {
        const cancelMsg: AIStreamPortClientMessage = {
          type: 'AI_STREAM_CANCEL',
          requestId,
        };
        port.postMessage(cancelMsg);
      } catch {
        // Ignore
      }
      cleanup();
    },
  };
}
