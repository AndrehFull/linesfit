import type { LlmChatOptions, LlmClient, LlmContentPart, LlmMessage, LlmResponse, LlmToolCall, KieConfig } from '../types.js';

/** kie.ai expõe os modelos Claude no formato Anthropic Messages (docs.kie.ai/market/claude). */
export const KIE_DEFAULT_BASE_URL = 'https://api.kie.ai/anthropic';
/** preço público do crédito: 1 crédito ≈ US$ 0,005 */
export const KIE_USD_PER_CREDIT = 0.005;
const DEFAULT_TIMEOUT_MS = 60_000;
/** o raciocínio do modelo conta em max_tokens; sem folga a resposta final sairia cortada */
const THINKING_HEADROOM_TOKENS = 4_000;

type Block = Record<string, unknown> & { type: string };
interface AnthropicMessage { role: 'user' | 'assistant'; content: Block[] }
interface KieResponse {
  model?: string;
  content?: Block[];
  stop_reason?: string;
  usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
  credits_consumed?: number;
  error?: { message?: string };
  /** envelope de erro próprio do kie.ai, que pode vir com HTTP 200 */
  code?: number;
  msg?: string;
}

function parseArgs(json: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(json);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function partToBlock(part: LlmContentPart): Block | null {
  if (part.type === 'text') return part.text.trim() ? { type: 'text', text: part.text } : null;
  const data = /^data:([^;,]+);base64,(.+)$/s.exec(part.image_url.url);
  return {
    type: 'image',
    source: data ? { type: 'base64', media_type: data[1], data: data[2] } : { type: 'url', url: part.image_url.url },
  };
}

function contentBlocks(content: LlmMessage['content']): Block[] {
  const parts: LlmContentPart[] = typeof content === 'string' ? [{ type: 'text', text: content }] : content ?? [];
  return parts.map(partToBlock).filter((b): b is Block => b !== null);
}

function contentText(content: LlmMessage['content']): string {
  if (typeof content === 'string') return content;
  return (content ?? []).map((p) => (p.type === 'text' ? p.text : '')).join('');
}

/** system vai para o campo próprio; papéis seguidos iguais são unidos; resultado de ferramenta é turno do usuário */
export function toAnthropicMessages(messages: LlmMessage[]): { system: Block[]; messages: AnthropicMessage[] } {
  const system: Block[] = [];
  const out: AnthropicMessage[] = [];
  const push = (role: AnthropicMessage['role'], blocks: Block[]): void => {
    if (blocks.length === 0) return;
    const last = out[out.length - 1];
    if (last?.role === role) last.content.push(...blocks);
    else out.push({ role, content: [...blocks] });
  };
  for (const m of messages) {
    if (m.role === 'system') system.push(...contentBlocks(m.content));
    else if (m.role === 'tool') push('user', [{ type: 'tool_result', tool_use_id: m.toolCallId ?? '', content: contentText(m.content) }]);
    else if (m.role === 'user') push('user', contentBlocks(m.content));
    else if (Array.isArray(m.providerBlocks)) push('assistant', m.providerBlocks as Block[]);
    else {
      push('assistant', [
        ...contentBlocks(m.content),
        ...(m.toolCalls ?? []).map((tc) => ({ type: 'tool_use', id: tc.id, name: tc.name, input: parseArgs(tc.arguments) })),
      ]);
    }
  }
  // a API exige que a conversa comece pelo usuário; o histórico pode começar por um comentário do coach
  if (out[0]?.role === 'assistant') out.unshift({ role: 'user', content: [{ type: 'text', text: '(continuação da conversa)' }] });
  return { system, messages: out };
}

export function createKieClient(config: KieConfig): LlmClient {
  const baseUrl = (config.baseUrl ?? KIE_DEFAULT_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const doFetch = config.fetchImpl ?? globalThis.fetch;
  const clean = (text: string): string => text.split(config.apiKey).join('[redacted]').slice(0, 300);

  return {
    provider: 'kie',
    model: config.model,
    async chat(messages: LlmMessage[], options: LlmChatOptions = {}): Promise<LlmResponse> {
      const converted = toAnthropicMessages(messages);
      // cache do prompt fixo e do contexto: as chamadas seguintes da mesma resposta releem isso a 10% do preço ou menos
      const system = converted.system.map((b, i) => (i < 2 ? { ...b, cache_control: { type: 'ephemeral' } } : b));
      if (options.responseFormat === 'json_object') system.push({ type: 'text', text: 'Responda somente com JSON válido, sem nenhum texto fora do JSON.' });
      // temperature não é enviada: não consta na documentação do kie.ai para estes modelos
      const body: Record<string, unknown> = {
        model: config.model,
        messages: converted.messages,
        stream: false, // o padrão do kie.ai é true
        max_tokens: (options.maxTokens ?? 4_096) + THINKING_HEADROOM_TOKENS,
      };
      if (system.length > 0) body.system = system;
      if (options.tools && options.tools.length > 0) {
        body.tools = options.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
        if (options.toolChoice === 'none') body.tool_choice = { type: 'none' };
      }

      const timeout = AbortSignal.timeout(timeoutMs);
      const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
      const started = Date.now();
      let res: Response;
      let raw: string;
      try {
        res = await doFetch(`${baseUrl}/v1/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.apiKey}`, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify(body),
          signal,
        });
        raw = await res.text();
      } catch (err) {
        if (options.signal?.aborted) throw new Error('kie.ai: requisição cancelada');
        if (timeout.aborted) throw new Error(`kie.ai: tempo esgotado após ${timeoutMs} ms`);
        throw new Error(`kie.ai: falha de rede (${clean(err instanceof Error ? err.message : String(err))})`);
      }

      let data: KieResponse | null = null;
      try { data = JSON.parse(raw) as KieResponse; } catch { /* tratado abaixo */ }
      if (!res.ok) throw new Error(`kie.ai HTTP ${res.status}: ${clean(data?.error?.message ?? data?.msg ?? raw) || res.statusText}`);
      if (!data || typeof data !== 'object') throw new Error('kie.ai: resposta não é JSON válido');
      if (data.error) throw new Error(`kie.ai: ${clean(data.error.message ?? 'erro desconhecido')}`);
      if (!Array.isArray(data.content)) throw new Error(`kie.ai: ${clean(data.msg ?? 'resposta sem conteúdo')}${data.code ? ` (código ${data.code})` : ''}`);

      const text = data.content.filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text as string).join('');
      const toolCalls: LlmToolCall[] = data.content
        .filter((b) => b.type === 'tool_use' && typeof b.name === 'string')
        .map((b, i) => ({ id: typeof b.id === 'string' ? b.id : `call_${i}`, name: b.name as string, arguments: JSON.stringify(b.input ?? {}) }));
      const message: LlmMessage = { role: 'assistant', content: text || null };
      if (toolCalls.length > 0) {
        message.toolCalls = toolCalls;
        message.providerBlocks = data.content;
      }
      const u = data.usage ?? {};
      return {
        message,
        usage: {
          inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
          outputTokens: u.output_tokens ?? 0,
          costUsd: typeof data.credits_consumed === 'number' ? data.credits_consumed * KIE_USD_PER_CREDIT : null,
        },
        model: data.model ?? config.model,
        provider: 'kie',
        latencyMs: Date.now() - started,
      };
    },
  };
}
