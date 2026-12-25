import { describe, expect, it, vi } from 'vitest';
import { analyzeMealPhoto, createKieClient, runCoachAgent } from '../src/index.js';
import { coachContext, recordingTools } from './fixtures.js';

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
const reply = (content: unknown[], extra: object = {}): object => ({
  type: 'message', role: 'assistant', model: 'claude-sonnet-5-6', content, stop_reason: 'end_turn',
  usage: { input_tokens: 100, output_tokens: 20, cache_creation_input_tokens: 30, cache_read_input_tokens: 50 }, credits_consumed: 0.14, ...extra,
});
function setup(...responses: Response[]) {
  const fetchImpl = vi.fn(async (_url: string, _init: RequestInit) => responses.shift()!);
  const client = createKieClient({ apiKey: 'segredo-1', model: 'claude-sonnet-5-6', fetchImpl: fetchImpl as unknown as typeof fetch });
  return { client, fetchImpl, body: (i: number) => JSON.parse(fetchImpl.mock.calls[i]![1].body as string) };
}

describe('createKieClient', () => {
  it('converte para o formato Messages e soma uso e custo', async () => {
    const { client, fetchImpl, body } = setup(json(reply([{ type: 'thinking', thinking: 'x', signature: 's' }, { type: 'text', text: 'Olá!' }])));
    const res = await client.chat([
      { role: 'system', content: 'sys' },
      { role: 'assistant', content: 'comentário antigo' },
      { role: 'system', content: 'instrução' },
      { role: 'user', content: [{ type: 'text', text: 'oi' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAA' } }] },
    ], { temperature: 0.3, maxTokens: 900 });
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://api.kie.ai/anthropic/v1/messages');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer segredo-1');
    const b = body(0);
    expect(b.stream).toBe(false);
    expect(b.max_tokens).toBeGreaterThan(900);
    expect(b).not.toHaveProperty('temperature');
    expect(b.system.map((s: { text: string }) => s.text)).toEqual(['sys', 'instrução']);
    expect(b.messages.map((m: { role: string }) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(b.messages[2].content[1]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAA' } });
    expect(res.message).toEqual({ role: 'assistant', content: 'Olá!' });
    expect(res.usage.inputTokens).toBe(180);
    expect(res.usage.costUsd).toBeCloseTo(0.0007);
  });

  it('o coach completa um ciclo com ferramentas, devolvendo os blocos originais intactos', async () => {
    const blocks = [
      { type: 'thinking', thinking: 'ver', signature: 'sig' },
      { type: 'tool_use', id: 't1', name: 'get_metrics', input: {} },
      { type: 'tool_use', id: 't2', name: 'get_progress', input: { days: 14 } },
    ];
    const { client, body } = setup(json(reply(blocks, { stop_reason: 'tool_use' })), json(reply([{ type: 'text', text: 'Você está no caminho.' }])));
    const r = await runCoachAgent({ context: coachContext({ userText: 'como estou?' }), tools: recordingTools(), llm: client });
    expect(r).toMatchObject({ mode: 'llm', provider: 'kie', messages: ['Você está no caminho.'] });
    expect(r.toolCalls.every((t) => t.ok)).toBe(true);
    const b = body(1);
    expect(b.tools[0]).toHaveProperty('input_schema');
    expect(b.messages.at(-2)).toEqual({ role: 'assistant', content: blocks });
    expect(b.messages.at(-1).content.map((c: { type: string; tool_use_id: string }) => [c.type, c.tool_use_id])).toEqual([['tool_result', 't1'], ['tool_result', 't2']]);
  });

  it('no último passo mantém as ferramentas declaradas com tool_choice none', async () => {
    const { client, body } = setup(
      json(reply([{ type: 'tool_use', id: 't1', name: 'get_metrics', input: {} }])), json(reply([{ type: 'text', text: 'ok' }])));
    await runCoachAgent({ context: coachContext({ userText: 'status?' }), tools: recordingTools(), llm: client, maxSteps: 2 });
    expect(body(1).tools.length).toBeGreaterThan(0);
    expect(body(1).tool_choice).toEqual({ type: 'none' });
    expect(body(1).messages.at(-1).role).toBe('user');
  });

  it('analisa foto de refeição', async () => {
    const meal = { status: 'complete', confidence: 'moderate', items: [{ name: 'arroz branco cozido', grams: 150, confidence: 'moderate' }] };
    const { client } = setup(json(reply([{ type: 'text', text: JSON.stringify(meal) }])));
    const r = await analyzeMealPhoto({ llm: client, imageBase64: 'AAA', mimeType: 'image/jpeg', hint: '' });
    expect(r.analysis.status).toBe('complete');
    expect(r.analysis.items).toHaveLength(1);
  });

  it('trata erros, inclusive envelope com HTTP 200, sem vazar a chave', async () => {
    const run = async (res: Response): Promise<string> => setup(res).client.chat([{ role: 'user', content: 'x' }]).then(() => '', (e: Error) => e.message);
    const unauthorized = await run(json({ error: { message: 'chave segredo-1 inválida' } }, 401));
    expect(unauthorized).toMatch(/HTTP 401/);
    expect(unauthorized).not.toContain('segredo-1');
    expect(await run(json({ code: 402, msg: 'sem créditos' }))).toMatch(/sem créditos.*402/);
    expect(await run(new Response('<html>'))).toMatch(/JSON/);
  });

  it('timeout', async () => {
    const fetchImpl = (_u: string, init: RequestInit) => new Promise<Response>((_r, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('aborted')));
    });
    const client = createKieClient({ apiKey: 'k', model: 'm', timeoutMs: 20, fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(client.chat([{ role: 'user', content: 'x' }])).rejects.toThrow(/tempo esgotado/);
  });
});
