import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_AI_PROMPTS,
  OpenAICompatibleProvider,
  buildChatMessages,
  extractDeltaFromSseData,
  parseAnkiCardFromOutput,
  parseSseBuffer,
  resolveChatCompletionsUrl,
} from '@/core/ai/provider';
import type { AIConfig } from '@/types';

const BASE_AI_CONFIG: AIConfig = {
  enabled: true,
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: 'sk-test-secret-key',
  model: 'deepseek-chat',
  prompts: { ...DEFAULT_AI_PROMPTS },
};

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe('core/ai/provider', () => {
  it('resolves OpenAI-compatible chat completions URLs cleanly for DeepSeek, OpenAI, and Gemini', () => {
    expect(resolveChatCompletionsUrl('https://api.deepseek.com/v1/')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
    expect(
      resolveChatCompletionsUrl(
        'https://generativelanguage.googleapis.com/v1beta/openai',
      ),
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
    expect(
      resolveChatCompletionsUrl('https://api.openai.com/v1/chat/completions'),
    ).toBe('https://api.openai.com/v1/chat/completions');
    expect(() => resolveChatCompletionsUrl('not-a-url')).toThrow();
  });

  it('builds prompt messages for quick_explain, batch_clear, and generate_anki with custom templates', () => {
    const quick = buildChatMessages(
      {
        task: 'quick_explain',
        quote: 'Shadow DOM',
        context: 'WXT uses Shadow DOM to isolate CSS.',
        pageTitle: 'WXT Guide',
      },
      { quickExplain: 'Explain {{quote}} on {{pageTitle}}.' },
    );
    expect(quick[1]?.content).toBe('Explain Shadow DOM on WXT Guide.');

    const batch = buildChatMessages({
      task: 'batch_clear',
      quote: '',
      pageTitle: 'React Docs',
      questions: [
        { index: 1, quote: 'useEffect cleanup', comment: 'When does it run?' },
        { index: 2, quote: 'hydration mismatch', comment: 'Why does it happen?' },
      ],
    });
    expect(batch[1]?.content).toContain('1. 原文：「useEffect cleanup」');
    expect(batch[1]?.content).toContain('2. 原文：「hydration mismatch」');
    expect(batch[1]?.content).toContain('When does it run?');
  });

  it('parses chunked SSE streams and Anki card outputs (JSON, fenced JSON, and fallback text)', () => {
    const first = parseSseBuffer('data: {"choices":[{"delta":{"content":"你"}}]}\n\ndata: {"cho');
    expect(first.dataLines).toHaveLength(1);
    expect(extractDeltaFromSseData(first.dataLines[0]!).delta).toBe('你');
    expect(first.remainder).toBe('data: {"cho');

    const second = parseSseBuffer(
      `${first.remainder}ices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n`,
    );
    expect(extractDeltaFromSseData(second.dataLines[0]!).delta).toBe('好');
    expect(extractDeltaFromSseData(second.dataLines[1]!).done).toBe(true);

    // Anki parser: raw JSON
    expect(
      parseAnkiCardFromOutput('{"front":"什么是闭包？","back":"函数与其词法环境的组合。"}'),
    ).toEqual({ front: '什么是闭包？', back: '函数与其词法环境的组合。' });

    // Anki parser: fenced JSON
    expect(
      parseAnkiCardFromOutput(
        '好的，卡片如下：\n```json\n{"front":"Shadow DOM 作用？","back":"隔离样式与 DOM 树。"}\n```',
      ),
    ).toEqual({ front: 'Shadow DOM 作用？', back: '隔离样式与 DOM 树。' });

    // Anki parser: Chinese key-value fallback
    expect(
      parseAnkiCardFromOutput('正面：什么是 LWW？\n背面：按最新时间戳胜出的冲突解决策略。'),
    ).toEqual({
      front: '什么是 LWW？',
      back: '按最新时间戳胜出的冲突解决策略。',
    });

    expect(parseAnkiCardFromOutput('unrelated plain text')).toBeNull();
  });

  it('strictly blocks AI requests when disabled without calling fetch', async () => {
    const fetchSpy = vi.fn();
    const provider = new OpenAICompatibleProvider(
      { ...BASE_AI_CONFIG, enabled: false },
      { fetchImpl: fetchSpy as unknown as typeof fetch },
    );

    await expect(
      provider.streamComplete(
        { task: 'quick_explain', quote: 'test' },
        () => {},
      ),
    ).rejects.toMatchObject({ code: 'DISABLED' });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('streams SSE deltas token-by-token and extracts structured Anki card on generate_anki', async () => {
    const sseChunks = [
      'data: {"choices":[{"delta":{"content":"{\\"front\\": \\"What is "}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"WXT?\\", \\"back\\": \\"Web extension framework.\\"}"}}]}\n\n',
      'data: [DONE]\n\n',
    ];

    const fetchMock = vi.fn(
      async () =>
        new Response(makeSseStream(sseChunks), {
          status: 200,
          headers: { 'Content-Type': 'text/event-stream' },
        }),
    );

    const provider = new OpenAICompatibleProvider(BASE_AI_CONFIG, {
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const deltas: string[] = [];
    const result = await provider.streamComplete(
      {
        task: 'generate_anki',
        quote: 'WXT is a web extension framework',
        pageTitle: 'WXT',
      },
      (delta) => deltas.push(delta),
    );

    expect(deltas).toHaveLength(2);
    expect(result.suggestedAnkiCard).toEqual({
      front: 'What is WXT?',
      back: 'Web extension framework.',
    });
  });

  it('returns friendly Chinese diagnostics on 401, 404, 429, and success in testConnection', async () => {
    const p401 = new OpenAICompatibleProvider(BASE_AI_CONFIG, {
      fetchImpl: vi.fn(async () => new Response('unauthorized', { status: 401 })),
    });
    const r401 = await p401.testConnection();
    expect(r401.ok).toBe(false);
    expect(r401.statusCode).toBe(401);
    expect(r401.message).toContain('API Key');

    const p404 = new OpenAICompatibleProvider(BASE_AI_CONFIG, {
      fetchImpl: vi.fn(async () => new Response('not found', { status: 404 })),
    });
    const r404 = await p404.testConnection();
    expect(r404.ok).toBe(false);
    expect(r404.message).toContain('Model Name');

    const p429 = new OpenAICompatibleProvider(BASE_AI_CONFIG, {
      fetchImpl: vi.fn(async () => new Response('rate limit', { status: 429 })),
    });
    const r429 = await p429.testConnection();
    expect(r429.ok).toBe(false);
    expect(r429.message).toContain('429');

    const pOk = new OpenAICompatibleProvider(BASE_AI_CONFIG, {
      fetchImpl: vi.fn(
        async () =>
          new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    });
    const rOk = await pOk.testConnection();
    expect(rOk.ok).toBe(true);
    expect(rOk.message).toContain('deepseek-chat');
  });
});
