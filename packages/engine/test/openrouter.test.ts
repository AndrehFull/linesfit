import { describe, expect, it, vi } from 'vitest';
import { createMockLlm, createOpenRouterClient, MOCK_THROW } from '../src/index.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const OK_BODY = {
  id: 'gen-1', model: 'openai/gpt-x', provider: 'OpenAI',
  choices: [{ message: { role: 'assistant', content: 'Olá!' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 120, completion_tokens: 30, cost: 0.00042 },
};

describe('createOpenRouterClient', () => {
  it('monta o request no formato OpenAI com headers, tools e usage.include', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => jsonResponse(OK_BODY));
    const client = createOpenRouterClient({ apiKey: 'sk-secret', model: 'openai/gpt-x', fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(client.provider).toBe('openrouter');
    expect(client.model).toBe('openai/gpt-x');
    const res = await client.chat(
      [
        { role: 'system', content: 'sys' },
        { role: 'assistant', content: null, toolCalls: [{ id: 'c1', name: 'get_metrics', arguments: '{}' }] },
        { role: 'tool', toolCallId: 'c1', name: 'get_metrics', content: '{"ok":true}' },
        { role: 'user', content: [{ type: 'text', text: 'oi' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }] },
      ],
      { tools: [{ name: 'get_metrics', description: 'd', parameters: { type: 'object', properties: {} } }], temperature: 0.3, maxTokens: 500, responseFormat: 'json_object' },
    );
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(init!.method).toBe('POST');
    const headers = init!.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer sk-secret');
    expect(headers['HTTP-Referer']).toBe('https://linesfit.app');
    expect(headers['X-Title']).toBe('LinesFit');
    const body = JSON.parse(init!.body as string);
    expect(body.model).toBe('openai/gpt-x');
    expect(body.usage).toEqual({ include: true });
    expect(body.temperature).toBe(0.3);
    expect(body.max_tokens).toBe(500);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.tools).toEqual([{ type: 'function', function: { name: 'get_metrics', description: 'd', parameters: { type: 'object', properties: {} } } }]);
    expect(body.messages[1]).toEqual({ role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_metrics', arguments: '{}' } }] });
    expect(body.messages[2]).toEqual({ role: 'tool', content: '{"ok":true}', tool_call_id: 'c1', name: 'get_metrics' });
    expect(body.messages[3].content[1]).toEqual({ type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } });

    expect(res.message).toEqual({ role: 'assistant', content: 'Olá!' });
    expect(res.usage).toEqual({ inputTokens: 120, outputTokens: 30, costUsd: 0.00042 });
    expect(res.model).toBe('openai/gpt-x');
    expect(res.provider).toMatch(/^openrouter/);
    expect(res.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('respeita baseUrl customizada', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(OK_BODY));
    await createOpenRouterClient({ apiKey: 'k', model: 'm', baseUrl: 'http://localhost:9999/v1/', fetchImpl: fetchImpl as unknown as typeof fetch }).chat([{ role: 'user', content: 'x' }]);
    expect((fetchImpl.mock.calls[0] as unknown[])[0]).toBe('http://localhost:9999/v1/chat/completions');
  });

  it('faz parsing de tool_calls', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({
      model: 'm', choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_9', type: 'function', function: { name: 'get_progress', arguments: '{"days":14}' } }] } }],
      usage: { prompt_tokens: 10, completion_tokens: 5 },
    }));
    const res = await createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl: fetchImpl as unknown as typeof fetch }).chat([{ role: 'user', content: 'x' }]);
    expect(res.message.toolCalls).toEqual([{ id: 'call_9', name: 'get_progress', arguments: '{"days":14}' }]);
    expect(res.message.content).toBeNull();
    expect(res.usage.costUsd).toBeNull();
  });

  it('erro HTTP com mensagem clara e sem vazar a chave', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: { message: 'Invalid key sk-secret-123', code: 401 } }, 401));
    const client = createOpenRouterClient({ apiKey: 'sk-secret-123', model: 'm', fetchImpl: fetchImpl as unknown as typeof fetch });
    const err = await client.chat([{ role: 'user', content: 'x' }]).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/HTTP 401/);
    expect((err as Error).message).not.toContain('sk-secret-123');
  });

  it('erro no corpo de resposta 200 e resposta sem choices', async () => {
    const f1 = vi.fn(async () => jsonResponse({ error: { message: 'rate limited' } }));
    await expect(createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl: f1 as unknown as typeof fetch }).chat([{ role: 'user', content: 'x' }])).rejects.toThrow(/rate limited/);
    const f2 = vi.fn(async () => jsonResponse({ choices: [] }));
    await expect(createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl: f2 as unknown as typeof fetch }).chat([{ role: 'user', content: 'x' }])).rejects.toThrow(/choices/);
  });

  it('timeout via AbortController', async () => {
    const fetchImpl = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    const client = createOpenRouterClient({ apiKey: 'k', model: 'm', timeoutMs: 20, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(client.chat([{ role: 'user', content: 'x' }])).rejects.toThrow(/tempo esgotado/);
  });

  it('falha de rede vira erro legível', async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError('fetch failed'); });
    await expect(createOpenRouterClient({ apiKey: 'k', model: 'm', fetchImpl: fetchImpl as unknown as typeof fetch }).chat([{ role: 'user', content: 'x' }])).rejects.toThrow(/falha de rede/);
  });
});

describe('createMockLlm', () => {
  it('retorna as mensagens do script em sequência e registra chamadas', async () => {
    const llm = createMockLlm([{ content: 'a' }, { toolCalls: [{ id: '1', name: 'get_metrics', arguments: '{}' }] }, { name: MOCK_THROW, content: 'boom' }]);
    expect((await llm.chat([{ role: 'user', content: 'x' }])).message.content).toBe('a');
    expect((await llm.chat([{ role: 'user', content: 'y' }])).message.toolCalls?.[0]?.name).toBe('get_metrics');
    await expect(llm.chat([])).rejects.toThrow('boom');
    await expect(llm.chat([])).rejects.toThrow(/exhausted/);
    expect(llm.calls).toHaveLength(4);
    expect(llm.calls[1]!.messages[0]!.content).toBe('y');
  });
});
