import type {
  AIConfig,
  AIPromptTemplates,
  AIProvider,
  AIRequest,
  AIResponse,
  AnkiCard,
} from '@/types';

export const DEFAULT_AI_PROMPTS: Readonly<AIPromptTemplates> = {
  quickExplain:
    '你是简洁精准的学习助教。请针对选中的概念「{{quote}}」（所在页面：{{pageTitle}}，前后语境：{{context}}），仅用两句大白话回答：\n1. 它是什么；\n2. 它在这里起什么作用。\n严禁废话、铺垫或客套。',
  batchClear:
    '你是高效的技术阅读助教。以下是我阅读《{{pageTitle}}》时标记的全部疑问，请按编号逐条极简拆解（每条不超过 2 句话，先给结论再给一句话原因或例子）：\n\n{{questionsList}}',
  makeAnkiCard:
    '请根据以下网页学习片段提炼 1 张极简、适合间隔重复复习的 Anki 卡片。\n页面：{{pageTitle}}\n原文：{{quote}}\n语境：{{context}}\n我的批注：{{comment}}\n\n请严格仅输出合法 JSON（不要 Markdown 代码块、不要多余解释）：\n{"front": "一个直击核心的简短问题", "back": "一句话精准答案"}',
};

export interface AIProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  model: string;
  placeholderKey: string;
}

export const AI_PROVIDER_PRESETS: readonly AIProviderPreset[] = [
  {
    id: 'deepseek',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    placeholderKey: 'sk-...',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    placeholderKey: 'sk-proj-...',
  },
  {
    id: 'gemini',
    label: 'Gemini（OpenAI 兼容）',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    placeholderKey: 'AIza...',
  },
] as const;

export const DEFAULT_AI_TIMEOUT_MS = 45_000;

export class AIRequestError extends Error {
  readonly code:
    | 'DISABLED'
    | 'INVALID_CONFIG'
    | 'AUTH_FAILED'
    | 'NOT_FOUND'
    | 'RATE_LIMITED'
    | 'TIMEOUT'
    | 'NETWORK'
    | 'ABORTED'
    | 'HTTP_ERROR';
  readonly statusCode?: number;

  constructor(
    message: string,
    options: {
      code: AIRequestError['code'];
      statusCode?: number;
    },
  ) {
    super(message);
    this.name = 'AIRequestError';
    this.code = options.code;
    this.statusCode = options.statusCode;
  }
}

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export function resolveChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new AIRequestError('请先填写 AI 服务的 Base URL。', {
      code: 'INVALID_CONFIG',
    });
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AIRequestError('Base URL 格式无效，请以 https:// 或 http:// 开头。', {
      code: 'INVALID_CONFIG',
    });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AIRequestError('Base URL 仅支持 https:// 或 http:// 协议。', {
      code: 'INVALID_CONFIG',
    });
  }

  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

export function renderPromptTemplate(
  template: string,
  variables: Record<string, string>,
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    return variables[key] ?? '';
  });
}

export function buildChatMessages(
  request: AIRequest,
  prompts?: Partial<AIPromptTemplates>,
): ChatMessage[] {
  const mergedPrompts: AIPromptTemplates = {
    quickExplain: prompts?.quickExplain?.trim() || DEFAULT_AI_PROMPTS.quickExplain,
    batchClear: prompts?.batchClear?.trim() || DEFAULT_AI_PROMPTS.batchClear,
    makeAnkiCard: prompts?.makeAnkiCard?.trim() || DEFAULT_AI_PROMPTS.makeAnkiCard,
  };

  const questionsList = (request.questions ?? [])
    .map((q) => {
      const parts = [`${q.index}. 原文：「${q.quote}」`];
      if (q.comment?.trim()) parts.push(`   疑问批注：${q.comment.trim()}`);
      if (q.context?.trim()) parts.push(`   语境：${q.context.trim()}`);
      return parts.join('\n');
    })
    .join('\n\n');

  const vars: Record<string, string> = {
    quote: request.quote || '',
    context: request.context || '（无额外语境）',
    comment: request.comment || '（无批注）',
    pageTitle: request.pageTitle || '当前网页',
    questionsList: questionsList || `1. 原文：「${request.quote}」`,
  };

  let template = mergedPrompts.quickExplain;
  if (request.task === 'batch_clear') {
    template = mergedPrompts.batchClear;
  } else if (request.task === 'generate_anki') {
    template = mergedPrompts.makeAnkiCard;
  } else if (request.userPrompt?.trim()) {
    template = request.userPrompt.trim();
  }

  return [
    {
      role: 'system',
      content: '你是一位克制、严谨、高密度的学习助教，始终使用清晰简洁的中文回答。',
    },
    {
      role: 'user',
      content: renderPromptTemplate(template, vars),
    },
  ];
}

/**
 * Splits buffered SSE stream text into complete `data:` payload lines while retaining trailing remainder.
 */
export function parseSseBuffer(buffer: string): {
  dataLines: string[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const remainder = lines.pop() ?? '';
  const dataLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(':')) continue;
    if (trimmed.startsWith('data:')) {
      dataLines.push(trimmed.slice(5).trim());
    }
  }

  return { dataLines, remainder };
}

/**
 * Extracts text delta from a single OpenAI-compatible SSE `data:` JSON payload.
 */
export function extractDeltaFromSseData(data: string): {
  delta?: string;
  done?: boolean;
} {
  if (data === '[DONE]') {
    return { done: true };
  }
  try {
    const parsed = JSON.parse(data) as {
      choices?: Array<{
        delta?: { content?: string | null };
        message?: { content?: string | null };
        finish_reason?: string | null;
      }>;
    };
    const choice = parsed.choices?.[0];
    const delta = choice?.delta?.content ?? choice?.message?.content ?? undefined;
    return {
      ...(typeof delta === 'string' && delta.length > 0 ? { delta } : {}),
      ...(choice?.finish_reason ? { done: false } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * Parses an Anki card (`front` / `back`) robustly from LLM output.
 * Supports pure JSON, fenced ```json blocks, and Chinese/English Front/Back key-value fallback.
 */
export function parseAnkiCardFromOutput(rawText: string): AnkiCard | null {
  const cleaned = rawText.trim();
  if (!cleaned) return null;

  // 1. Try direct JSON or JSON extracted from code fence / braces
  const jsonCandidates: string[] = [cleaned];
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    jsonCandidates.unshift(fenceMatch[1].trim());
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    jsonCandidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of jsonCandidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      const front =
        typeof parsed.front === 'string'
          ? parsed.front.trim()
          : typeof parsed.Front === 'string'
            ? parsed.Front.trim()
            : '';
      const back =
        typeof parsed.back === 'string'
          ? parsed.back.trim()
          : typeof parsed.Back === 'string'
            ? parsed.Back.trim()
            : '';
      if (front && back) {
        return { front, back };
      }
    } catch {
      // Try next candidate
    }
  }

  // 2. Fallback: "正面：... 背面：..." or "Front: ... Back: ..."
  const frontMatch = cleaned.match(
    /(?:^|\n)\s*(?:正面|问题|Front|Q)\s*[:：]\s*([\s\S]+?)(?=\n\s*(?:背面|答案|Back|A)\s*[:：]|$)/i,
  );
  const backMatch = cleaned.match(
    /(?:^|\n)\s*(?:背面|答案|Back|A)\s*[:：]\s*([\s\S]+)$/i,
  );
  if (frontMatch?.[1] && backMatch?.[1]) {
    const front = frontMatch[1].trim();
    const back = backMatch[1].trim();
    if (front && back) {
      return { front, back };
    }
  }

  return null;
}

function mapHttpError(status: number, bodyText: string): AIRequestError {
  if (status === 401 || status === 403) {
    return new AIRequestError(
      `认证失败（${status}）：API Key 无效或无权限访问当前模型，请检查密钥设置。`,
      { code: 'AUTH_FAILED', statusCode: status },
    );
  }
  if (status === 404) {
    return new AIRequestError(
      '接口或模型不存在（404）：请检查 Base URL 与 Model Name 是否正确。',
      { code: 'NOT_FOUND', statusCode: status },
    );
  }
  if (status === 429) {
    return new AIRequestError(
      '请求频率超限或账户余额不足（429），请稍后重试或检查 API 额度。',
      { code: 'RATE_LIMITED', statusCode: status },
    );
  }
  const snippet = bodyText.trim().slice(0, 140);
  return new AIRequestError(
    snippet
      ? `AI 接口返回异常（HTTP ${status}）：${snippet}`
      : `AI 接口返回异常（HTTP ${status}），请稍后重试。`,
    { code: 'HTTP_ERROR', statusCode: status },
  );
}

export interface OpenAICompatibleProviderOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** When true (default), strictly blocks requests if `config.enabled === false`. */
  enforceEnabled?: boolean;
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly id = 'openai-compatible';
  readonly displayName = 'OpenAI Compatible (BYOK)';

  private readonly config: AIConfig;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly enforceEnabled: boolean;

  constructor(config: AIConfig, options: OpenAICompatibleProviderOptions = {}) {
    this.config = config;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS;
    this.enforceEnabled = options.enforceEnabled ?? true;
  }

  private validateForRequest(skipEnabledCheck = false): {
    url: string;
    apiKey: string;
    model: string;
  } {
    if (!skipEnabledCheck && this.enforceEnabled && !this.config.enabled) {
      throw new AIRequestError('AI 助教当前处于关闭状态，请先在设置页启用。', {
        code: 'DISABLED',
      });
    }
    const url = resolveChatCompletionsUrl(this.config.baseUrl);
    const apiKey = this.config.apiKey.trim();
    const model = this.config.model.trim();
    if (!apiKey) {
      throw new AIRequestError('请先填写你的 API Key（BYOK 模式）。', {
        code: 'INVALID_CONFIG',
      });
    }
    if (!model) {
      throw new AIRequestError('请先填写 Model Name（如 deepseek-chat、gpt-4o-mini）。', {
        code: 'INVALID_CONFIG',
      });
    }
    return { url, apiKey, model };
  }

  async testConnection(): Promise<{
    ok: boolean;
    message: string;
    statusCode?: number;
  }> {
    try {
      const { url, apiKey, model } = this.validateForRequest(true);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(this.timeoutMs, 15_000));

      try {
        const res = await this.fetchImpl(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 4,
            stream: false,
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const text = await res.text().catch(() => '');
          const err = mapHttpError(res.status, text);
          return { ok: false, message: err.message, statusCode: res.status };
        }

        return {
          ok: true,
          statusCode: res.status,
          message: `AI 接口连接成功（模型：${model}），可以正常使用流式助教。`,
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      if (err instanceof AIRequestError) {
        return { ok: false, message: err.message, statusCode: err.statusCode };
      }
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          message: 'AI 接口连接超时，请检查网络或代理设置。',
        };
      }
      return {
        ok: false,
        message: '无法连接到 AI 接口，请检查 Base URL 与网络连通性。',
      };
    }
  }

  /**
   * Streams tokens via Server-Sent Events (SSE) and returns the final assembled `AIResponse`.
   */
  async streamComplete(
    request: AIRequest,
    onDelta: (delta: string) => void,
    externalSignal?: AbortSignal,
  ): Promise<AIResponse> {
    const { url, apiKey, model } = this.validateForRequest(false);
    const messages = buildChatMessages(request, this.config.prompts);

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        clearTimeout(timer);
        throw new AIRequestError('已取消生成。', { code: 'ABORTED' });
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await this.fetchImpl(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          stream: true,
          temperature: request.task === 'generate_anki' ? 0.3 : 0.4,
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw mapHttpError(res.status, errText);
      }

      const contentType = res.headers.get('content-type') ?? '';
      let fullText = '';

      // Graceful fallback if upstream proxy ignored `stream: true` and returned JSON
      if (contentType.includes('application/json') || !res.body) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = json.choices?.[0]?.message?.content ?? '';
        if (content) {
          fullText = content;
          onDelta(content);
        }
      } else {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const { dataLines, remainder } = parseSseBuffer(buffer);
          buffer = remainder;

          for (const data of dataLines) {
            const parsed = extractDeltaFromSseData(data);
            if (parsed.done) break;
            if (parsed.delta) {
              fullText += parsed.delta;
              onDelta(parsed.delta);
            }
          }
        }

        // Flush any remaining buffered line
        if (buffer.trim()) {
          const { dataLines } = parseSseBuffer(`${buffer}\n`);
          for (const data of dataLines) {
            const parsed = extractDeltaFromSseData(data);
            if (parsed.delta) {
              fullText += parsed.delta;
              onDelta(parsed.delta);
            }
          }
        }
      }

      const suggestedAnkiCard =
        request.task === 'generate_anki'
          ? (parseAnkiCardFromOutput(fullText) ?? undefined)
          : undefined;

      return {
        content: fullText.trim(),
        suggestedAnkiCard,
        model,
      };
    } catch (err) {
      if (err instanceof AIRequestError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        if (timedOut) {
          throw new AIRequestError('AI 响应超时，请稍后重试。', {
            code: 'TIMEOUT',
          });
        }
        throw new AIRequestError('已取消生成。', { code: 'ABORTED' });
      }
      throw new AIRequestError('连接 AI 服务失败，请检查网络或 Base URL。', {
        code: 'NETWORK',
      });
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async complete(request: AIRequest): Promise<AIResponse> {
    return this.streamComplete(request, () => {});
  }
}
