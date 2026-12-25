import type { LlmChatOptions, LlmClient, LlmMessage, LlmResponse, LlmToolCall, OpenRouterConfig } from '../types.js';

export const OPENROUTER_DEFAULT_BASE_URL = 'https://openrouter.ai/api/v1';
const DEFAULT_TIMEOUT_MS = 45_000;

interface OpenAiToolCall { id?: string; type?: string; function?: { name?: string; arguments?: string } }
interface OpenAiMessage { role?: string; content?: unknown; tool_calls?: OpenAiToolCall[] }
interface OpenAiResponse {
  id?: string;
  model?: string;
  provider?: string;
  choices?: Array<{ message?: OpenAiMessage; finish_reason?: string }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { message?: string; code?: number | string };
}

export function toOpenAiMessage(m: LlmMessage): Record<string, unknown> {
  const out: Record<string, unknown> = { role: m.role, content: m.content };
  if (m.toolCalls && m.toolCalls.length > 0) {
    out.tool_calls = m.toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: tc.arguments } }));
  }
  if (m.toolCallId !== undefined) out.tool_call_id = m.toolCallId;
  if (m.name !== undefined) out.name = m.name;
  return out;
}

function contentToText(content: unknown): string | null {
  if (content === null || content === undefined) return null;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((p) => (p && typeof p === 'object' && 'text' in p && typeof p.text === 'string' ? p.text : '')).join('');
  }
  return String(content);
}

function redact(text: string, secret: string): string {
  return secret ? text.split(secret).join('[redacted]') : text;
}

export function createOpenRouterClient(config: OpenRouterConfig): LlmClient {
  const baseUrl = (config.baseUrl ?? OPENROUTER_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch = config.fetchImpl ?? globalThis.fetch;

  return {
    provider: 'openrouter',
    model: config.model,
    async chat(messages: LlmMessage[], options: LlmChatOptions = {}): Promise<LlmResponse> {
      const body: Record<string, unknown> = {
        model: config.model,
        messages: messages.map(toOpenAiMessage),
        usage: { include: true },
      };
      if (options.tools && options.tools.length > 0) {
        body.tools = options.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }));
        body.tool_choice = options.toolChoice ?? 'auto';
      }
      if (options.temperature !== undefined) body.temperature = options.temperature;
      if (options.maxTokens !== undefined) body.max_tokens = options.maxTokens;
      if (options.responseFormat === 'json_object') body.response_format = { type: 'json_object' };

      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
      const onExternalAbort = (): void => controller.abort();
      if (options.signal) {
        if (options.signal.aborted) controller.abort();
        else options.signal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const started = Date.now();
      try {
        let res: Response;
        try {
          res = await doFetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${config.apiKey}`,
              'HTTP-Referer': 'https://linesfit.app',
              'X-Title': config.appName ?? 'LinesFit',
            },
            body: JSON.stringify(body),
            signal: controller.signal,
          });
        } catch (err) {
          if (timedOut) throw new Error(`OpenRouter: tempo esgotado após ${timeoutMs} ms`);
          if (controller.signal.aborted) throw new Error('OpenRouter: requisição cancelada');
          throw new Error(`OpenRouter: falha de rede (${redact(err instanceof Error ? err.message : String(err), config.apiKey)})`);
        }

        const raw = await res.text().catch(() => '');
        if (!res.ok) {
          let detail = raw;
          try {
            const parsed = JSON.parse(raw) as OpenAiResponse;
            if (parsed.error?.message) detail = parsed.error.message;
          } catch { /* keep raw */ }
          throw new Error(`OpenRouter HTTP ${res.status}: ${redact(detail, config.apiKey).slice(0, 300) || res.statusText}`);
        }
        let data: OpenAiResponse;
        try {
          data = JSON.parse(raw) as OpenAiResponse;
        } catch {
          throw new Error('OpenRouter: resposta não é JSON válido');
        }
        if (data.error) throw new Error(`OpenRouter: ${redact(data.error.message ?? 'erro desconhecido', config.apiKey).slice(0, 300)}`);
        const choice = data.choices?.[0]?.message;
        if (!choice) throw new Error('OpenRouter: resposta sem choices');

        const toolCalls: LlmToolCall[] = (choice.tool_calls ?? [])
          .filter((tc) => tc.function?.name)
          .map((tc, idx) => ({ id: tc.id ?? `call_${idx}`, name: tc.function?.name ?? '', arguments: tc.function?.arguments ?? '{}' }));
        const message: LlmMessage = { role: 'assistant', content: contentToText(choice.content) };
        if (toolCalls.length > 0) message.toolCalls = toolCalls;

        return {
          message,
          usage: {
            inputTokens: data.usage?.prompt_tokens ?? 0,
            outputTokens: data.usage?.completion_tokens ?? 0,
            costUsd: typeof data.usage?.cost === 'number' ? data.usage.cost : null,
          },
          model: data.model ?? config.model,
          provider: data.provider ? `openrouter:${data.provider}` : 'openrouter',
          latencyMs: Date.now() - started,
        };
      } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}
