import { checkIns, coachMessages, coachNotes, coachProposals, eq, progressEntries } from '@linesfit/database';
import { createMockLlm } from '@linesfit/engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { CoachToolsFactory, monthStart } from '../src/coach/coach-tools.factory.js';
import type { AuthUser } from '../src/common/types.js';
import { registerUser, sampleInterview, testDb, userRow, useTestApp } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
async function setup(name: string) {
  const { agent, me } = await registerUser(ctx.app, name);
  await agent.put('/v1/profile').send(sampleInterview);
  const u = await userRow(me.id);
  const owner = { tenantId: u.tenantId, userId: u.id };
  const tools = ctx.app.get(CoachToolsFactory).create({ ...owner, timezone: 'America/Sao_Paulo' } as AuthUser);
  return { agent, owner, tools };
}

describe('memória de longo prazo', () => {
  it('lesão antiga e conversa sobrevivem a muitas notas e avisos; propostas entram no contexto', async () => {
    const { agent, owner } = await setup('Longa');
    const now = Date.now();
    await testDb.db.insert(coachNotes).values([
      { ...owner, category: 'injury', content: 'joelho operado', createdAt: new Date(now - 300 * 86_400_000) },
      ...Array.from({ length: 60 }, (_, i) => ({ ...owner, category: 'other' as const, content: `nota-${i}`, createdAt: new Date(now - 100_000 + i) })),
    ]);
    await testDb.db.insert(coachMessages).values([
      { ...owner, role: 'user', trigger: 'user_message', content: 'conversa-de-ontem', createdAt: new Date(now - 86_400_000) },
      ...Array.from({ length: 20 }, (_, i) => ({ ...owner, role: 'coach' as const, trigger: 'meal_logged' as const, content: `aviso-${i};`, createdAt: new Date(now - 50_000 + i) })),
    ]);
    await testDb.db.insert(coachProposals).values({ ...owner, kind: 'deload', title: 'Semana leve', rationale: 'x', payload: { type: 'deload' } });
    const llm = createMockLlm([{ content: 'ok' }]);
    const registry = ctx.app.get(LlmRegistry);
    registry.override({ coach: llm });
    try { await agent.post('/v1/coach/messages').send({ text: 'oi' }); } finally { registry.override({ coach: null }); }
    const sent = JSON.stringify(llm.calls[0]!.messages);
    for (const text of ['joelho operado', 'nota-59', 'conversa-de-ontem', 'aviso-19;', 'Semana leve']) expect(sent).toContain(text);
    expect(sent).not.toContain('aviso-16;');
  });

  it('atualiza nota no lugar, só a do próprio usuário', async () => {
    const [a, b] = [await setup('NotaA'), await setup('NotaB')];
    const { id } = await a.tools.saveMemoryNote({ category: 'injury', content: 'ombro dói' });
    await a.tools.saveMemoryNote({ category: 'injury', content: 'ombro melhorou', replacesId: id });
    await expect(b.tools.saveMemoryNote({ category: 'injury', content: 'invasão', replacesId: id })).rejects.toThrow(/não existe/);
    const rows = await testDb.db.select().from(coachNotes).where(eq(coachNotes.userId, a.owner.userId));
    expect(rows.map((r) => r.content)).toEqual(['ombro melhorou']);
  });

  it('resume meses passados e busca texto antigo, sem ver dados de outro usuário', async () => {
    const [a, b] = [await setup('BuscaA'), await setup('BuscaB')];
    const today = new Date().toISOString().slice(0, 10);
    const old = monthStart(today, 7).slice(0, 7);
    await testDb.db.insert(progressEntries).values({ ...a.owner, recordedAt: new Date(`${old}-15T12:00:00Z`), weightKg: 90 } as never);
    await testDb.db.insert(checkIns).values({ ...a.owner, date: `${old}-16`, sleepQuality: 3, energy: 3, soreness: 3, stress: 3, painLocations: ['shoulder'], notes: 'Ombro doeu 100% no supino' });
    await testDb.db.insert(coachMessages).values({ ...a.owner, role: 'user', trigger: 'user_message', content: 'meu ombro ainda incomoda' });
    expect(await a.tools.getPeriodSummary({ months: 3, endMonthsAgo: 0, bucket: 'month' })).toEqual([]);
    const past = await a.tools.getPeriodSummary({ months: 2, endMonthsAgo: 6, bucket: 'month' });
    expect(past).toHaveLength(1);
    expect(past[0]).toMatchObject({ period: old, painDays: { shoulder: 1 } });
    expect(past[0]!.avgWeightKg).toBe(90);
    const hits = await a.tools.searchHistory({ query: 'ombro', limit: 10 });
    expect(hits.map((h) => h.source)).toEqual(['check_in', 'chat']);
    expect(await a.tools.searchHistory({ query: '100%', limit: 10 })).toHaveLength(1);
    expect(await a.tools.searchHistory({ query: '1_0', limit: 10 })).toHaveLength(0);
    expect(await b.tools.searchHistory({ query: 'ombro', limit: 10 })).toEqual([]);
    expect(await b.tools.getPeriodSummary({ months: 18, endMonthsAgo: 0, bucket: 'month' })).toEqual([]);
  });
});
