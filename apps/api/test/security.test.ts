/**
 * Regressões da revisão de backend/segurança: concorrência, limites de entrada, CSRF, rate limit,
 * piso de segurança nutricional, logs sem conteúdo sensível, export/exclusão completos.
 */
import {
  coachMessageSchema, consentSchema, consentStateSchema, decideProposalResponseSchema, exportSchema, markReadResponseSchema,
  nutritionTargetsSchema, trainingPlanSchema, workoutSchema,
} from '@linesfit/contracts';
import { and, coachMessages, coachNotes, coachProposals, eq, generatedPlans, sql } from '@linesfit/database';
import { createMockLlm } from '@linesfit/engine';
import { DrizzleQueryError } from 'drizzle-orm/errors';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { CoachEventsService } from '../src/coach/coach-events.service.js';
import { CoachToolsFactory, MAX_NOTES_PER_USER } from '../src/coach/coach-tools.factory.js';
import { MAX_CONTEXT_NOTES } from '../src/coach/coach.service.js';
import { safeErrorMessage, safeStack } from '../src/common/safe-error.js';
import type { AuthUser } from '../src/common/types.js';
import {
  insertActivePlan, PASSWORD, registerUser, sampleInterview, testDb, uniqueEmail, userRow, useTestApp, type Agent,
} from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });

async function authUser(userId: string): Promise<AuthUser> {
  const u = await userRow(userId);
  return { userId: u.id, tenantId: u.tenantId, timezone: u.timezone, sessionId: 'test' };
}

async function onboarded(name: string): Promise<{ agent: Agent; userId: string; email: string }> {
  const { agent, me, email } = await registerUser(ctx.app, name);
  expect((await agent.put('/v1/profile').send(sampleInterview)).status).toBe(200);
  return { agent, userId: me.id, email };
}

describe('contratos: consentimentos, me e markRead', () => {
  it('GET /v1/consents devolve a última decisão por finalidade', async () => {
    const { agent } = await registerUser(ctx.app, 'Consent');
    const initial = consentStateSchema.parse((await agent.get('/v1/consents')).body);
    expect(initial.map((c) => c.purpose).sort()).toEqual(['privacy', 'terms']); // gravados no cadastro
    expect(initial.find((c) => c.purpose === 'ai_analysis')).toBeUndefined();

    const granted = await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    expect(granted.status).toBe(201);
    expect(consentSchema.parse(granted.body)).toMatchObject({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'revoked' });
    const state = consentStateSchema.parse((await agent.get('/v1/consents')).body);
    expect(state.filter((c) => c.purpose === 'ai_analysis')).toEqual([expect.objectContaining({ decision: 'revoked' })]);

    // outro usuário não enxerga
    const other = await registerUser(ctx.app, 'ConsentB');
    const otherState = consentStateSchema.parse((await other.agent.get('/v1/consents')).body);
    expect(otherState.find((c) => c.purpose === 'ai_analysis')).toBeUndefined();
  });

  it('PATCH /v1/auth/me usa o schema do contrato (+ fuso IANA validado/normalizado)', async () => {
    const { agent } = await registerUser(ctx.app, 'Tz');
    expect((await agent.patch('/v1/auth/me').send({})).status).toBe(400);
    expect((await agent.patch('/v1/auth/me').send({ timezone: 'Marte/Olympus' })).status).toBe(400);
    const ok = await agent.patch('/v1/auth/me').send({ timezone: 'america/recife' });
    expect(ok.status).toBe(200);
    expect(ok.body.timezone).toBe('America/Recife');
  });

  it('markRead valida com markReadRequestSchema (máx. 200 ids) e responde markReadResponseSchema', async () => {
    const { agent } = await registerUser(ctx.app, 'Read');
    const ids = Array.from({ length: 201 }, () => crypto.randomUUID());
    expect((await agent.post('/v1/coach/messages/read').send({ ids })).status).toBe(400);
    const res = await agent.post('/v1/coach/messages/read').send({});
    expect(markReadResponseSchema.parse(res.body)).toEqual({ updated: 0 });
  });
});

describe('concorrência', () => {
  it('dois "gerar plano" simultâneos não dão 500 (lock na ativação de plano)', async () => {
    const { agent, userId } = await onboarded('Gen');
    const results = await Promise.all([agent.post('/v1/plans/training/generate'), agent.post('/v1/plans/training/generate')]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    for (const r of results) trainingPlanSchema.parse(r.body);
    const active = await testDb.db.select().from(generatedPlans)
      .where(and(eq(generatedPlans.userId, userId), eq(generatedPlans.status, 'active')));
    expect(active.map((p) => p.type).sort()).toEqual(['nutrition', 'training']);
  });

  it('GET /nutrition/targets simultâneos (recalculam e salvam) não dão 500', async () => {
    const { agent } = await onboarded('Targets');
    const results = await Promise.all(Array.from({ length: 4 }, () => agent.get('/v1/nutrition/targets')));
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    for (const r of results) nutritionTargetsSchema.parse(r.body);
  });

  it('concluir o mesmo treino duas vezes ao mesmo tempo: um 200, um 409, um só coach post_workout', async () => {
    const { agent, userId } = await onboarded('Done');
    await insertActivePlan(userId);
    const w = workoutSchema.parse((await agent.post('/v1/workouts').send({ dayKey: 'A' })).body);
    const results = await Promise.all([
      agent.post(`/v1/workouts/${w.id}/complete`).send({ perceivedEffort: 7 }),
      agent.post(`/v1/workouts/${w.id}/complete`).send({ perceivedEffort: 7 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    await ctx.app.get(CoachEventsService).drain();
    const post = await testDb.db.select().from(coachMessages)
      .where(and(eq(coachMessages.userId, userId), eq(coachMessages.trigger, 'post_workout')));
    expect(post).toHaveLength(1);
  });

  it('aceitar a mesma proposta duas vezes ao mesmo tempo: um 200, um 409, uma só versão nova do plano', async () => {
    const { agent, userId } = await onboarded('Accept');
    await insertActivePlan(userId);
    const u = await userRow(userId);
    const [p] = await testDb.db.insert(coachProposals).values({
      tenantId: u.tenantId, userId, kind: 'deload', title: 'Deload', rationale: 'RPE alto', payload: { type: 'deload' },
    }).returning();
    const results = await Promise.all([
      agent.post(`/v1/coach/proposals/${p!.id}/accept`),
      agent.post(`/v1/coach/proposals/${p!.id}/accept`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const ok = decideProposalResponseSchema.parse(results.find((r) => r.status === 200)!.body);
    expect(ok.proposal.status).toBe('accepted');
    const plans = await testDb.db.select().from(generatedPlans)
      .where(and(eq(generatedPlans.userId, userId), eq(generatedPlans.type, 'training')));
    expect(plans).toHaveLength(2); // o inserido + exatamente uma versão nova
    const [row] = await testDb.db.select().from(coachProposals).where(eq(coachProposals.id, p!.id));
    expect(row!.appliedPlanId).toBe(ok.plan!.id);
  });

  it('falha ao aplicar devolve a proposta para pendente', async () => {
    const { agent, userId } = await onboarded('AcceptFail');
    const u = await userRow(userId);
    // sem plano ativo → 409 ao aplicar
    const [p] = await testDb.db.insert(coachProposals).values({
      tenantId: u.tenantId, userId, kind: 'new_block', title: 'Novo bloco', rationale: 'x', payload: { type: 'new_block' },
    }).returning();
    expect((await agent.post(`/v1/coach/proposals/${p!.id}/accept`)).status).toBe(409);
    const [row] = await testDb.db.select().from(coachProposals).where(eq(coachProposals.id, p!.id));
    expect(row).toMatchObject({ status: 'pending', decidedAt: null });
  });

  it('execuções do coach do mesmo usuário são serializadas (a 2ª vê a resposta da 1ª)', async () => {
    const { agent } = await onboarded('Serial');
    const llm = createMockLlm([{ content: 'resposta-um' }, { content: 'resposta-dois' }]);
    const registry = ctx.app.get(LlmRegistry);
    registry.override({ coach: llm });
    try {
      const [r1, r2] = await Promise.all([
        agent.post('/v1/coach/messages').send({ text: 'mensagem-um' }),
        agent.post('/v1/coach/messages').send({ text: 'mensagem-dois' }),
      ]);
      expect([r1.status, r2.status]).toEqual([201, 201]);
      const history = coachMessageSchema.array().parse((await agent.get('/v1/coach/messages')).body);
      // a ordem de chegada das duas requisições varia; o que importa é não intercalar (user, coach, user, coach)
      expect(history.map((m) => m.role)).toEqual(['user', 'coach', 'user', 'coach']);
      expect([history[1]!.content, history[3]!.content]).toEqual(['resposta-um', 'resposta-dois']);
      expect([history[0]!.content, history[2]!.content].sort()).toEqual(['mensagem-dois', 'mensagem-um']);
      const second = JSON.stringify(llm.calls[1]!.messages);
      expect(second).toContain('resposta-um');
    } finally {
      registry.override({ coach: null });
    }
  });

  it('createProposal concorrente com payload idêntico grava uma única proposta', async () => {
    const { userId } = await onboarded('PropRace');
    const tools = ctx.app.get(CoachToolsFactory).create(await authUser(userId));
    const draft = { kind: 'deload' as const, title: 'Deload', rationale: 'RPE alto', evidence: ['RPE 9,5'], payload: { type: 'deload' as const } };
    const [a, b, c] = await Promise.all([tools.createProposal(draft), tools.createProposal(draft), tools.createProposal(draft)]);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect(await testDb.db.select().from(coachProposals).where(eq(coachProposals.userId, userId))).toHaveLength(1);
  });
});

describe('coach: custo e segurança', () => {
  it('contexto leva no máximo MAX_CONTEXT_NOTES notas (as mais recentes)', async () => {
    const { agent, userId } = await onboarded('Notes');
    const u = await userRow(userId);
    const base = Date.now() - 100_000;
    await testDb.db.insert(coachNotes).values(Array.from({ length: MAX_CONTEXT_NOTES + 20 }, (_, i) => ({
      tenantId: u.tenantId, userId, category: 'other' as const, content: `nota-${i}`, createdAt: new Date(base + i * 1000),
    })));
    const llm = createMockLlm([{ content: 'ok' }]);
    const registry = ctx.app.get(LlmRegistry);
    registry.override({ coach: llm });
    try {
      expect((await agent.post('/v1/coach/messages').send({ text: 'oi' })).status).toBe(201);
    } finally {
      registry.override({ coach: null });
    }
    const contextMsg = String(llm.calls[0]!.messages[1]!.content);
    const memory = JSON.parse(contextMsg.slice(contextMsg.indexOf('{'))).memory as string[];
    expect(memory).toHaveLength(MAX_CONTEXT_NOTES);
    expect(memory.at(-1)).toContain(`nota-${MAX_CONTEXT_NOTES + 19}`);
    expect(memory.some((m) => m.endsWith('nota-0'))).toBe(false);
  });

  it(`save_memory_note recusa acima de ${MAX_NOTES_PER_USER} notas por usuário`, async () => {
    const { userId } = await onboarded('NotesFull');
    const u = await userRow(userId);
    await testDb.db.insert(coachNotes).values(Array.from({ length: MAX_NOTES_PER_USER }, (_, i) => ({
      tenantId: u.tenantId, userId, category: 'other' as const, content: `n${i}`,
    })));
    const tools = ctx.app.get(CoachToolsFactory).create(await authUser(userId));
    await expect(tools.saveMemoryNote({ category: 'other', content: 'mais uma' })).rejects.toThrow(/memória cheia/);
  });

  it('proposta nutrition_target abaixo do piso de segurança é aplicada no piso', async () => {
    const { agent, userId } = await onboarded('Floor');
    await agent.get('/v1/nutrition/targets');
    const u = await userRow(userId);
    // forjada direto no banco (simula LLM/offline que escapou da validação)
    const [p] = await testDb.db.insert(coachProposals).values({
      tenantId: u.tenantId, userId, kind: 'nutrition_target', title: 'Dieta 1000', rationale: 'x',
      payload: { type: 'nutrition_target', energyKcal: 1000, proteinGrams: 120 },
    }).returning();
    const res = await agent.post(`/v1/coach/proposals/${p!.id}/accept`);
    expect(res.status).toBe(200);
    const { targets } = decideProposalResponseSchema.parse(res.body);
    // amostra: mulher, 64 kg, 168 cm → piso = max(TMB≈1380, 1200)
    expect(targets!.energyKcal).toBeGreaterThanOrEqual(1200);
    expect(targets!.energyKcal).toBeGreaterThan(1000);
    expect(targets!.explanation).toMatch(/piso de segurança/);
  });
});

describe('validação de entrada', () => {
  let agent: Agent;
  beforeAll(async () => {
    ({ agent } = await onboarded('Input'));
  });

  it('caractere NUL no JSON → 400 (antes: erro do Postgres → 500)', async () => {
    const res = await agent.post('/v1/coach/messages').set('Content-Type', 'application/json').send('{"text":"oi\\u0000tudo bem"}');
    expect(res.status).toBe(400);
    const meal = await agent.post('/v1/meals').set('Content-Type', 'application/json')
      .send('{"mealType":"lunch","items":[{"name":"a\\u0000","energyKcal":1,"proteinGrams":0,"carbohydrateGrams":0,"fatGrams":0}]}');
    expect(meal.status).toBe(400);
  });

  it('corpo grande fora da análise de foto → 413; análise aceita corpo grande', async () => {
    const big = await agent.post('/v1/meals/describe').send({ text: 'arroz', pad: 'x'.repeat(300 * 1024) });
    expect(big.status).toBe(413);
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    const photo = await agent.post('/v1/meals/analyze').send({ imageBase64: `/9j/${'A'.repeat(1_000_000)}`, mimeType: 'image/jpeg' });
    expect(photo.status).toBe(200); // sem chave → unavailable
  });

  it('imagem que não é JPEG/PNG/WebP real, ou com mimeType trocado → 400', async () => {
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    const notImage = Buffer.from('<?php echo "oi"; ?>'.repeat(20)).toString('base64');
    expect((await agent.post('/v1/meals/analyze').send({ imageBase64: notImage, mimeType: 'image/jpeg' })).status).toBe(400);
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]).toString('base64');
    expect((await agent.post('/v1/meals/analyze').send({ imageBase64: png, mimeType: 'image/jpeg' })).status).toBe(400);
    expect((await agent.post('/v1/meals/analyze').send({ imageBase64: png, mimeType: 'image/png' })).status).toBe(200);
    expect((await agent.post('/v1/meals/analyze').send({ imageBase64: `${'!'.repeat(200)}`, mimeType: 'image/png' })).status).toBe(400);
  });

  it('exerciseId e foodId com tamanho limitado', async () => {
    const { userId } = await onboarded('Len');
    const u = await registerUser(ctx.app, 'Len2');
    await u.agent.put('/v1/profile').send(sampleInterview);
    await insertActivePlan(u.me.id);
    const w = await u.agent.post('/v1/workouts').send({ dayKey: 'A' });
    const res = await u.agent.post(`/v1/workouts/${w.body.id}/sets`).send({ exerciseId: 'x'.repeat(81), setNumber: 1, loadKg: 10, repetitions: 5 });
    expect(res.status).toBe(400);
    const meal = await agent.post('/v1/meals').send({ mealType: 'lunch', items: [{ name: 'a', foodId: 'f'.repeat(81), energyKcal: 1, proteinGrams: 0, carbohydrateGrams: 0, fatGrams: 0 }] });
    expect(meal.status).toBe(400);
    expect(userId).toBeTruthy();
  });

  it('pesagem no futuro → 400', async () => {
    const future = new Date(Date.now() + 2 * 86_400_000).toISOString();
    expect((await agent.post('/v1/progress').send({ weightKg: 70, recordedAt: future })).status).toBe(400);
  });

  it('IDs malformados nunca dão 500', async () => {
    for (const path of ['/v1/workouts/abc', '/v1/workouts/------------------------------------']) {
      expect((await agent.get(path)).status).toBe(400);
    }
    expect((await agent.delete('/v1/meals/1%27%20or%201=1')).status).toBe(400);
    expect((await agent.post('/v1/coach/proposals/00000000-0000-0000-0000-00000000000g/accept')).status).toBe(400);
    expect((await agent.get('/v1/coach/messages?before=nao-e-data')).status).toBe(400);
    expect((await agent.get('/v1/nutrition/day?date=2026-02-30')).status).toBe(400);
  });
});

describe('auth e CSRF', () => {
  it('POST com Origin estrangeira → 403; Origin do app e GET passam', async () => {
    const { agent } = await registerUser(ctx.app, 'Csrf');
    const evil = await agent.post('/v1/coach/messages').set('Origin', 'https://evil.example').send({ text: 'oi' });
    expect(evil.status).toBe(403);
    expect((await agent.delete('/v1/account').set('Origin', 'https://evil.example')).status).toBe(403);
    expect((await agent.get('/v1/auth/me').set('Origin', 'https://evil.example')).status).toBe(200);
    expect((await agent.post('/v1/coach/messages/read').set('Origin', 'http://localhost:3000').send({})).status).toBe(200);
  });

  it('password spraying: muitas falhas do mesmo IP com e-mails diferentes → 429', async () => {
    const server = ctx.app.getHttpServer();
    const victim = await registerUser(ctx.app, 'Victim');
    let last = 0;
    for (let i = 0; i < 20; i++) {
      last = (await request(server).post('/v1/auth/login').set('X-Test', 'spray').send({ email: uniqueEmail(`spray${i}`), password: 'chute-123' })).status;
    }
    expect(last).toBe(401);
    const blocked = await request(server).post('/v1/auth/login').send({ email: victim.email, password: PASSWORD });
    expect(blocked.status).toBe(429);
  });
});

describe('privacidade', () => {
  it('erros de consulta do drizzle não vão para o log com os parâmetros (conteúdo do usuário)', () => {
    const err = new DrizzleQueryError('insert into "coach_notes" ("content") values ($1)', ['Tenho bulimia'], Object.assign(new Error('value too long'), { code: '22001' }));
    const msg = safeErrorMessage(err);
    expect(msg).not.toContain('bulimia');
    expect(msg).toContain('22001');
    expect(safeStack(err) ?? '').not.toContain('bulimia');
  });

  it('export inclui histórico de consentimentos e todas as versões da entrevista', async () => {
    const { agent } = await onboarded('Exp');
    await agent.put('/v1/profile').send({ ...sampleInterview, weightKg: 63 });
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'revoked' });
    const bundle = exportSchema.parse((await agent.get('/v1/account/export')).body);
    expect(bundle.consents.map((c) => `${c.purpose}:${c.decision}`)).toEqual(
      expect.arrayContaining(['terms:granted', 'privacy:granted', 'ai_analysis:granted', 'ai_analysis:revoked']),
    );
    expect(bundle.profileVersions.map((p) => p.version)).toEqual([1, 2]);
  });

  it('DELETE /account não deixa nenhuma linha do tenant em nenhuma tabela', async () => {
    const { agent, userId } = await onboarded('Wipe');
    await insertActivePlan(userId);
    const w = await agent.post('/v1/workouts').send({ dayKey: 'A' });
    await agent.post(`/v1/workouts/${w.body.id}/sets`).send({ exerciseId: 'bench_press', setNumber: 1, loadKg: 30, repetitions: 10 });
    await agent.post(`/v1/workouts/${w.body.id}/complete`).send({ perceivedEffort: 7 });
    await agent.post('/v1/meals').send({ mealType: 'lunch', items: [{ name: 'Arroz', energyKcal: 200, proteinGrams: 4, carbohydrateGrams: 44, fatGrams: 0.5 }] });
    await agent.post('/v1/checkins').send({ sleepQuality: 3, energy: 3, soreness: 3, painLocations: ['shoulder'] });
    await agent.post('/v1/coach/messages').send({ text: 'senti dor no peito e falta de ar' }); // safety flag
    await ctx.app.get(CoachEventsService).drain();
    const { tenantId } = await userRow(userId);

    expect((await agent.delete('/v1/account')).status).toBe(204);
    await ctx.app.get(CoachEventsService).drain();

    const tables = await testDb.db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'tenant_id'`);
    expect(tables.length).toBeGreaterThan(10);
    for (const { table_name } of tables) {
      const rows = await testDb.db.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(table_name)} where tenant_id = ${tenantId}`);
      expect({ table: table_name, n: rows[0]!.n }).toEqual({ table: table_name, n: 0 });
    }
  });
});
