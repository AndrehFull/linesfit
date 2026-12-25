import { describe, expect, it } from 'vitest';
import { createMockLlm, looksGarbled, runCoachAgent, summarizePeriods } from '../src/index.js';
import { checkIn, coachContext, recordingTools, weighIn, workout } from './fixtures.js';

describe('looksGarbled', () => {
  it('pega os casos reais vistos no kie.ai', () => {
    expect(looksGarbled('halteres de 28–30 kg por mão€')).toBe(true);
    expect(looksGarbled('a評 ideia é voltar')).toBe(true);
    expect(looksGarbled('Reavaliо o supino')).toBe(true); // "о" cirílico
  });
  it('não acusa português, símbolos, emojis, β-alanina nem letras que o usuário usou', () => {
    expect(looksGarbled('**62,5 kg × 8** → ≤ 3/10, 1ª série, R$ 20, € 5, β-alanina 5 µg 💪')).toBe(false);
    expect(looksGarbled('Oi, Иван!', 'name: Иван')).toBe(false);
  });
});

describe('agente: texto corrompido', () => {
  const run = (script: Parameters<typeof createMockLlm>[0]) => {
    const llm = createMockLlm(script);
    const tools = recordingTools();
    return runCoachAgent({ context: coachContext({ userText: 'oi' }), tools, llm }).then((r) => ({ r, llm, tools }));
  };
  it('pede de novo uma vez e mostra a resposta limpa', async () => {
    const { r } = await run([{ content: 'a評 ideia' }, { content: 'a ideia' }]);
    expect(r).toMatchObject({ mode: 'llm', messages: ['a ideia'], garbledReplies: 1 });
    expect(r.usage!.inputTokens).toBe(200);
  });
  it('duas seguidas: cai para offline, sem mostrar o texto ruim', async () => {
    const { r } = await run([{ content: 'a評' }, { content: 'mão€' }]);
    expect(r).toMatchObject({ mode: 'offline', garbledReplies: 2 });
    expect(r.messages.join()).not.toMatch(/評|€/);
  });
  it('não grava nota corrompida', async () => {
    const { r, tools } = await run([
      { toolCalls: [{ id: '1', name: 'save_memory_note', arguments: '{"category":"injury","content":"dor no оmbro"}' }] }, { content: 'ok' }]);
    expect(tools.notes).toHaveLength(0);
    expect(r.toolCalls).toEqual([{ name: 'save_memory_note', ok: false }]);
  });
});

describe('agente: memória e coerência', () => {
  it('contexto leva propostas recentes e data nas mensagens antigas; replaces vira o id da nota', async () => {
    const llm = createMockLlm([
      { toolCalls: [
        { id: '1', name: 'save_memory_note', arguments: '{"category":"injury","content":"ombro melhorou","replaces":"n1"}' },
        { id: '2', name: 'save_memory_note', arguments: '{"category":"injury","content":"outra coisa","replaces":"n9"}' }] },
      { content: 'ok' }]);
    const tools = recordingTools();
    const r = await runCoachAgent({ llm, tools, context: coachContext({
      userText: 'ombro melhorou',
      notes: [{ id: 'id-1', category: 'injury', content: 'ombro dói', createdAt: '2026-10-01T10:00:00.000Z' }],
      recentProposals: [{ kind: 'deload', title: 'Semana leve', rationale: 'fadiga', status: 'pending', createdAt: '2026-12-20T12:00:00.000Z' }],
      recentMessages: [{ role: 'user', content: 'hoje dormi mal', createdAt: '2026-12-01T12:00:00.000Z' }],
    }) });
    expect(tools.notes).toEqual([{ category: 'injury', content: 'ombro melhorou', replacesId: 'id-1' }]);
    expect(r.toolCalls.map((t) => t.ok)).toEqual([true, false]);
    const sent = JSON.stringify(llm.calls[0]!.messages);
    expect(sent).toContain('Semana leve');
    expect(sent).toContain('[2026-12-01] hoje dormi mal');
  });
});

describe('summarizePeriods', () => {
  it('agrupa por mês e semana, do mais recente ao mais antigo', () => {
    const base = {
      timezone: 'America/Sao_Paulo', meals: [],
      workouts: [
        workout('2026-06-10T12:00:00Z', { 'barbell-bench-press': [{ load: 50, reps: 10, rpe: 8 }] }),
        // 01:00 UTC de 1º/12 ainda é 30/11 em São Paulo
        workout('2026-12-01T01:00:00Z', { 'barbell-bench-press': [{ load: 60, reps: 10, rpe: 8 }] }),
      ],
      progress: [weighIn('2026-06-10T12:00:00Z', 84), weighIn('2026-06-12T12:00:00Z', 83)],
      checkIns: [{ ...checkIn('2026-06-10'), painLocations: ['shoulder' as const] }],
    };
    const months = summarizePeriods({ ...base, bucket: 'month' });
    expect(months.map((p) => p.period)).toEqual(['2026-11', '2026-06']);
    expect(months[1]).toMatchObject({ workouts: 1, avgWeightKg: 83.5, painDays: { shoulder: 1 }, avgKcal: null });
    expect(Object.values(months[0]!.bestE1rmKg)[0]).toBeGreaterThan(Object.values(months[1]!.bestE1rmKg)[0]!);
    expect(summarizePeriods({ ...base, bucket: 'week' }).map((p) => p.period)).toEqual(['2026-11-30', '2026-06-08']);
  });
});
