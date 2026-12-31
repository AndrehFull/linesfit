import type { KieConfig, LlmChatOptions, LlmClient, LlmMessage, LlmResponse } from '../types.js';
import { KIE_USD_PER_CREDIT } from './kie.js';

/** Modelos GPT do kie.ai, no formato OpenAI Responses (docs.kie.ai/market/chat). Só texto e imagem, sem ferramentas. */
export const KIE_GPT_BASE_URL = 'https://api.kie.ai/codex';
const DEFAULT_TIMEOUT_MS = 60_000;

interface GptResponse {
  output?: Array<{ content?: Array<{ type?: string; text?: string; refusal?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  credits_consumed?: number;
  error?: { message?: string } | null;
  /** erro do próprio kie.ai, que pode vir com HTTP 200 */
  code?: number;
  msg?: string;
}

function toInput(m: LlmMessage): { role: string; content: unknown[] } {
  const parts = typeof m.content === 'string' ? [{ type: 'text' as const, text: m.content }] : m.content ?? [];
  return { role: m.role, content: parts.map((p) => (p.type === 'text' ? { type: 'input_text', text: p.text } : { type: 'input_image', image_url: p.image_url.url })) };
}

export function createKieGptClient(config: KieConfig): LlmClient {
  const baseUrl = (config.baseUrl ?? KIE_GPT_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch = config.fetchImpl ?? globalThis.fetch;
  const clean = (text: string): string => text.split(config.apiKey).join('[redacted]').slice(0, 300);
  return {
    provider: 'kie',
    model: config.model,
    async chat(messages: LlmMessage[], options: LlmChatOptions = {}): Promise<LlmResponse> {
      const timeout = AbortSignal.timeout(timeoutMs);
      const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
      const started = Date.now();
      let status: number;
      let raw: string;
      try {
        const res = await doFetch(`${baseUrl}/v1/responses`, {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify({ model: config.model, stream: false, reasoning: { effort: 'low' }, input: messages.map(toInput) }),
        });
        status = res.status;
        raw = await res.text();
      } catch (err) {
        if (timeout.aborted) throw new Error(`kie.ai: tempo esgotado após ${timeoutMs} ms`);
        throw new Error(`kie.ai: falha de rede (${clean(err instanceof Error ? err.message : String(err))})`);
      }
      let data: GptResponse | null = null;
      try { data = JSON.parse(raw) as GptResponse; } catch { /* tratado abaixo */ }
      if (status === 200 && data?.code && data.code !== 200) status = data.code;
      if (status !== 200) throw new Error(`kie.ai HTTP ${status}: ${clean(data?.error?.message ?? data?.msg ?? raw)}`);
      if (data?.error) throw new Error(`kie.ai: ${clean(data.error.message ?? 'erro desconhecido')}`);
      const blocks = (data?.output ?? []).flatMap((o) => o.content ?? []);
      const text = blocks.map((b) => b.text ?? '').join('');
      if (!text && blocks.some((b) => b.refusal)) throw new Error('kie.ai HTTP 400: o modelo recusou o pedido');
      if (!data || !text) throw new Error('kie.ai: resposta sem conteúdo');
      return {
        message: { role: 'assistant', content: text }, model: config.model, provider: 'kie', latencyMs: Date.now() - started,
        usage: {
          inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0,
          costUsd: typeof data.credits_consumed === 'number' ? data.credits_consumed * KIE_USD_PER_CREDIT : null,
        },
      };
    },
  };
}
