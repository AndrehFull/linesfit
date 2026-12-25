import {
  bodyInsightsSchema, coachMessageSchema, coachProposalSchema, decideProposalResponseSchema, exerciseSchema, foodSchema,
  mealAnalysisSchema, meSchema, nutritionTargetsSchema, sendCoachMessageResponseSchema, statusSignalSchema, todaySchema,
  trainingPlanSchema, workoutSchema, type TrainingPlan,
} from '@linesfit/contracts';
import { aiUsageLog, and, coachAlerts, coachMessages, coachNotes, coachProposals, eq, safetyFlags, scheduledRuns, sessions, workoutSets, workouts } from '@linesfit/database';
import { createMockLlm } from '@linesfit/engine';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { AlertsService } from '../src/coach/alerts.service.js';
import { CoachEventsService } from '../src/coach/coach-events.service.js';
import { SchedulerService } from '../src/scheduler/scheduler.service.js';
import { registerUser, sampleInterview, testDb, userRow, useTestApp, type Agent } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
const drain = () => ctx.app.get(CoachEventsService).drain();
const DAY = 86_400_000;

let agent: Agent;
let userId: string;
let plan: TrainingPlan;

async function owner(id: string) {
  const u = await userRow(id);
  return { tenantId: u.tenantId, userId: u.id };
}

/** Insere treinos concluídos idênticos (mesma carga/reps) → estagnação. */
async function insertStagnantHistory(uid: string, exerciseId: string, name: string) {
  const o = await owner(uid);
  for (let i = 5; i >= 1; i--) {
    const at = new Date(Date.now() - i * 7 * DAY);
    const [w] = await testDb.db.insert(workouts).values({
      ...o, generatedPlanId: plan.id, dayKey: 'A', name: 'Treino A', status: 'completed', startedAt: at,
      completedAt: new Date(at.getTime() + 3600_000), perceivedEffort: 8, plannedExercises: plan.content.days[0]!.exercises,
    }).returning();
    for (let s = 1; s <= 3; s++) {
      await testDb.db.insert(workoutSets).values({
        tenantId: o.tenantId, workoutId: w!.id, exerciseId, exerciseName: name, position: 0, setNumber: s,
        loadKg: 80, repetitions: 8, rpe: 8, completedAt: at,
      });
    }
  }
}

beforeAll(async () => {
  const u = await registerUser(ctx.app, 'Carla');
  agent = u.agent;
  userId = u.me.id;
});

describe('onda 2: plano, hoje, treino, coach, alertas', () => {
  it('PATCH /auth/me valida e atualiza fuso e nome', async () => {
    expect((await agent.patch('/v1/auth/me').send({ timezone: 'Mars/Olympus' })).status).toBe(400);
    expect((await agent.patch('/v1/auth/me').send({})).status).toBe(400);
    const res = await agent.patch('/v1/auth/me').send({ displayName: 'Carla Souza', timezone: 'america/recife' });
    expect(res.status).toBe(200);
    expect(meSchema.parse(res.body)).toMatchObject({ displayName: 'Carla Souza', timezone: 'America/Recife' });
    await agent.patch('/v1/auth/me').send({ timezone: 'America/Sao_Paulo' });
  });

  it('generate sem entrevista → 409; com entrevista gera plano + metas, versionando', async () => {
    expect((await agent.post('/v1/plans/training/generate')).status).toBe(409);
    await agent.put('/v1/profile').send(sampleInterview);
    const r1 = await agent.post('/v1/plans/training/generate').send({});
    expect(r1.status).toBe(201);
    const p1 = trainingPlanSchema.parse(r1.body);
    expect(p1).toMatchObject({ version: 1, status: 'active' });
    expect(p1.content.days).toHaveLength(3);

    const r2 = await agent.post('/v1/plans/training/generate').send({});
    plan = trainingPlanSchema.parse(r2.body);
    expect(plan.version).toBe(2);
    const list = z.array(trainingPlanSchema).parse((await agent.get('/v1/plans/training')).body);
    expect(list.map((p) => [p.version, p.status])).toEqual([[2, 'active'], [1, 'archived']]);

    const targets = nutritionTargetsSchema.parse((await agent.get('/v1/nutrition/targets')).body);
    expect(targets.method).toBe('formula');
    expect(targets.energyKcal).toBeGreaterThan(1500);
  });

  it('GET /today completo', async () => {
    const today = todaySchema.parse((await agent.get('/v1/today')).body);
    expect(today.onboardingCompleted).toBe(true);
    expect(today.greeting).toMatch(/^(Bom dia|Boa tarde|Boa noite), Carla!$/);
    expect(today.signals.map((s) => s.area).sort()).toEqual(['body', 'nutrition', 'recovery', 'training']);
    expect(today.nextWorkout?.planId).toBe(plan.id);
    expect(today.nextWorkout?.day.key).toBe(plan.content.days[0]!.key);
    expect(today.nextWorkout?.suggestions).toHaveLength(plan.content.days[0]!.exercises.length);
    expect(today.nextWorkout?.inProgressWorkoutId).toBeNull();
    expect(today.nextWorkout?.completedToday).toBe(false);
    expect(today.nutrition.targets).not.toBeNull();
    expect(today.streakWeeks).toBe(0);
  });

  it('estagnação → treino com sugestões → complete dispara coach offline + alerta + proposta', async () => {
    const target = plan.content.days[0]!.exercises[0]!;
    await insertStagnantHistory(userId, target.exerciseId, target.name);

    const today = todaySchema.parse((await agent.get('/v1/today')).body);
    expect(today.nextWorkout?.day.key).toBe(plan.content.days[1]!.key); // rotação após o último A

    const started = await agent.post('/v1/workouts').send({ dayKey: 'A' });
    expect(started.status).toBe(201);
    const w = workoutSchema.parse(started.body);
    const sug = w.suggestions.find((s) => s.exerciseId === target.exerciseId)!;
    expect(sug.lastPerformance).toMatch(/80/);
    expect(sug.loadKg).not.toBeNull();

    expect((await agent.get('/v1/today')).body.nextWorkout.inProgressWorkoutId).toBe(w.id);

    for (let s = 1; s <= 3; s++) {
      await agent.post(`/v1/workouts/${w.id}/sets`).send({ exerciseId: target.exerciseId, setNumber: s, loadKg: 80, repetitions: 8, rpe: 8 });
    }
    const done = await agent.post(`/v1/workouts/${w.id}/complete`).send({ perceivedEffort: 8 });
    expect(done.status).toBe(200);
    expect(workoutSchema.parse(done.body).status).toBe('completed'); // resposta continua sendo o treino
    await drain();

    const msgs = z.array(coachMessageSchema).parse((await agent.get('/v1/coach/messages')).body);
    const post = msgs.find((m) => m.trigger === 'post_workout');
    expect(post?.role).toBe('coach');
    const alertMsg = msgs.find((m) => m.trigger === 'alert')!;
    expect(alertMsg.content).toMatch(/Sem evolução/);
    expect(alertMsg.proposalIds.length).toBeGreaterThan(0);

    const o = await owner(userId);
    const alerts = await testDb.db.select().from(coachAlerts).where(eq(coachAlerts.userId, o.userId));
    expect(alerts.some((a) => a.kind === 'stagnation' && a.exerciseId === target.exerciseId && a.messageId === alertMsg.id)).toBe(true);

    const usage = await testDb.db.select().from(aiUsageLog).where(eq(aiUsageLog.userId, o.userId));
    expect(usage.map((u) => u.task)).toEqual(expect.arrayContaining(['coach:post_workout', 'coach:alert']));
    expect(usage.every((u) => u.provider === 'offline' && u.succeeded)).toBe(true);

    // dedupe: nova varredura não repete o alerta
    const again = await ctx.app.get(AlertsService).sweep({ ...o, timezone: 'America/Sao_Paulo', sessionId: 't' });
    expect(again.newAlerts).toEqual([]);
  });

  it('aceitar a troca cria nova versão do plano', async () => {
    const target = plan.content.days[0]!.exercises[0]!;
    const pending = z.array(coachProposalSchema).parse((await agent.get('/v1/coach/proposals?status=pending')).body);
    const swap = pending.find((p) => p.payload.type === 'swap_exercise')!;
    expect(swap.payload).toMatchObject({ fromExerciseId: target.exerciseId, dayKey: 'A' });

    const res = await agent.post(`/v1/coach/proposals/${swap.id}/accept`);
    expect(res.status).toBe(200);
    const decided = decideProposalResponseSchema.parse(res.body);
    expect(decided.proposal.status).toBe('accepted');
    expect(decided.plan?.version).toBe(3);
    const dayA = decided.plan!.content.days.find((d) => d.key === 'A')!;
    const to = swap.payload.type === 'swap_exercise' ? swap.payload.toExerciseId : '';
    expect(dayA.exercises.map((e) => e.exerciseId)).toContain(to);
    expect(dayA.exercises.map((e) => e.exerciseId)).not.toContain(target.exerciseId);

    expect((await agent.get('/v1/plans/training/active')).body.version).toBe(3);
    expect((await agent.post(`/v1/coach/proposals/${swap.id}/accept`)).status).toBe(409);
    plan = decided.plan!;
  });

  it('aceitar nutrition_target salva novas metas (e o recálculo respeita)', async () => {
    const o = await owner(userId);
    const [p] = await testDb.db.insert(coachProposals).values({
      ...o, kind: 'nutrition_target', title: 'Subir meta', rationale: 'peso estável',
      payload: { type: 'nutrition_target', energyKcal: 2500, proteinGrams: 140 },
    }).returning();
    const decided = decideProposalResponseSchema.parse((await agent.post(`/v1/coach/proposals/${p!.id}/accept`)).body);
    expect(decided.plan).toBeNull();
    expect(decided.targets).toMatchObject({ energyKcal: 2500, proteinGrams: 140 });
    const t = nutritionTargetsSchema.parse((await agent.get('/v1/nutrition/targets')).body);
    expect(t).toMatchObject({ energyKcal: 2500, proteinGrams: 140 });
  });

  it('aceitar deload mantém exercícios e reduz séries', async () => {
    const o = await owner(userId);
    const [p] = await testDb.db.insert(coachProposals).values({ ...o, kind: 'deload', title: 'Deload', rationale: 'RPE alto', payload: { type: 'deload' } }).returning();
    const decided = decideProposalResponseSchema.parse((await agent.post(`/v1/coach/proposals/${p!.id}/accept`)).body);
    expect(decided.plan?.content.deload).toBe(true);
    expect(decided.plan!.content.days[0]!.exercises.map((e) => e.exerciseId)).toEqual(plan.content.days[0]!.exercises.map((e) => e.exerciseId));
    plan = decided.plan!;
  });

  it('propostas pendentes com mais de 14 dias expiram', async () => {
    const o = await owner(userId);
    const [p] = await testDb.db.insert(coachProposals).values({
      ...o, kind: 'other', title: 'Antiga', rationale: 'x', payload: { type: 'none' }, createdAt: new Date(Date.now() - 20 * DAY),
    }).returning();
    const all = z.array(coachProposalSchema).parse((await agent.get('/v1/coach/proposals')).body);
    expect(all.find((x) => x.id === p!.id)?.status).toBe('expired');
    expect((await agent.post(`/v1/coach/proposals/${p!.id}/accept`)).status).toBe(409);
  });

  it('weekly-review', async () => {
    const res = await agent.post('/v1/coach/weekly-review').send({});
    expect(res.status).toBe(200);
    const out = sendCoachMessageResponseSchema.parse(res.body);
    expect(out.mode).toBe('offline');
    expect(out.messages[0]).toMatchObject({ role: 'coach', trigger: 'weekly_review' });
    expect(out.messages[0]!.content).toMatch(/Revisão da semana/);
  });

  it('insights status e body válidos', async () => {
    const status = z.array(statusSignalSchema).parse((await agent.get('/v1/insights/status')).body);
    expect(status).toHaveLength(4);

    const before = bodyInsightsSchema.parse((await agent.get('/v1/insights/body')).body);
    expect(before.first?.weightKg).toBe(sampleInterview.weightKg); // sem pesagens → entrevista
    expect(before.muscles).toHaveLength(11);

    await agent.post('/v1/progress').send({ recordedAt: new Date(Date.now() - 10 * DAY).toISOString(), weightKg: 64.5, measurements: { waistCm: 72 } });
    await agent.post('/v1/progress').send({ weightKg: 63.8 });
    const body = bodyInsightsSchema.parse((await agent.get('/v1/insights/body')).body);
    expect(body.sex).toBe('female');
    expect(body.first).toMatchObject({ weightKg: 64.5, heightCm: 168, measurements: { waistCm: 72 } });
    expect(body.current).toMatchObject({ weightKg: 63.8, measurements: { waistCm: 72 } });
    expect(body.lines.map((l) => l.id).sort()).toEqual(['nutrition', 'recovery', 'strength', 'weight']);
  });

  it('foods e exercises do engine', async () => {
    const foods = z.array(foodSchema).parse((await agent.get('/v1/foods?q=arroz')).body);
    expect(foods.length).toBeGreaterThan(0);
    expect(foods[0]!.name.toLowerCase()).toContain('arroz');
    const ex = z.array(exerciseSchema).parse((await agent.get('/v1/exercises')).body);
    expect(ex.some((e) => e.id === plan.content.days[0]!.exercises[0]!.exerciseId)).toBe(true);
  });

  it('meals/analyze exige consentimento; sem chave → unavailable e uso logado', async () => {
    // '/9j/' = FF D8 FF (assinatura JPEG)
    const body = { imageBase64: `/9j/${'A'.repeat(196)}`, mimeType: 'image/jpeg', hint: 'arroz e feijão' };
    expect((await agent.post('/v1/meals/analyze').send(body)).status).toBe(403);
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    const res = await agent.post('/v1/meals/analyze').send(body);
    expect(res.status).toBe(200);
    expect(mealAnalysisSchema.parse(res.body).status).toBe('unavailable');
    const o = await owner(userId);
    const logs = await testDb.db.select().from(aiUsageLog).where(and(eq(aiUsageLog.userId, o.userId), eq(aiUsageLog.task, 'meal_photo')));
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ provider: 'offline', succeeded: false });
  });
});

describe('onda 2: conversa com o coach', () => {
  let chat: Agent;
  let chatUserId: string;

  beforeAll(async () => {
    const u = await registerUser(ctx.app, 'Davi');
    chat = u.agent;
    chatUserId = u.me.id;
  });

  afterAll(() => ctx.app.get(LlmRegistry).override({ coach: null }));

  it('sem entrevista: resposta fixa pedindo o perfil', async () => {
    const out = sendCoachMessageResponseSchema.parse((await chat.post('/v1/coach/messages').send({ text: 'Oi' })).body);
    expect(out.messages.map((m) => m.role)).toEqual(['user', 'coach']);
    expect(out.messages[1]!.content).toMatch(/entrevista/);
  });

  it('user_message offline', async () => {
    await chat.put('/v1/profile').send(sampleInterview);
    await chat.post('/v1/plans/training/generate');
    const res = await chat.post('/v1/coach/messages').send({ text: 'Dormi mal hoje, só 4 horas' });
    expect(res.status).toBe(201);
    const out = sendCoachMessageResponseSchema.parse(res.body);
    expect(out.mode).toBe('offline');
    expect(out.messages[0]).toMatchObject({ role: 'user', content: 'Dormi mal hoje, só 4 horas' });
    expect(out.messages[1]!.role).toBe('coach');
    expect(out.messages[0]!.readAt).not.toBeNull();
  });

  it('com LLM mock injetado: tool call salva nota e resposta vem do modelo', async () => {
    const mock = createMockLlm([
      { content: null, toolCalls: [{ id: 'call_1', name: 'save_memory_note', arguments: JSON.stringify({ category: 'routine', content: 'Treina às 6h antes do trabalho' }) }] },
      { content: 'Anotado! Vamos manter os treinos cedo.' },
    ]);
    ctx.app.get(LlmRegistry).override({ coach: mock });
    const out = sendCoachMessageResponseSchema.parse((await chat.post('/v1/coach/messages').send({ text: 'Eu treino às 6h antes do trabalho' })).body);
    expect(out.mode).toBe('llm');
    expect(out.messages[1]!.content).toBe('Anotado! Vamos manter os treinos cedo.');
    expect(mock.calls).toHaveLength(2);
    // contexto inclui as mensagens anteriores
    expect(JSON.stringify(mock.calls[0]!.messages)).toContain('Dormi mal hoje');

    const notes = (await chat.get('/v1/coach/notes')).body as Array<{ content: string }>;
    expect(notes.map((n) => n.content)).toContain('Treina às 6h antes do trabalho');

    const o = await owner(chatUserId);
    const [usage] = await testDb.db.select().from(aiUsageLog)
      .where(and(eq(aiUsageLog.userId, o.userId), eq(aiUsageLog.provider, 'mock')));
    expect(usage).toMatchObject({ model: 'mock-model', inputTokens: 200, outputTokens: 40, costUsdMicros: 200, succeeded: true });
    const [msg] = await testDb.db.select().from(coachMessages).where(eq(coachMessages.aiRunId, usage!.id));
    expect(msg?.content).toBe('Anotado! Vamos manter os treinos cedo.');
  });

  it('LLM falhando cai para offline e registra falha', async () => {
    ctx.app.get(LlmRegistry).override({ coach: createMockLlm([{ name: '__throw__', content: 'timeout' }]) });
    const out = sendCoachMessageResponseSchema.parse((await chat.post('/v1/coach/messages').send({ text: 'Bora treinar?' })).body);
    expect(out.mode).toBe('offline');
    const o = await owner(chatUserId);
    const failed = await testDb.db.select().from(aiUsageLog).where(and(eq(aiUsageLog.userId, o.userId), eq(aiUsageLog.succeeded, false)));
    expect(failed.length).toBe(1);
  });

  it('mensagem de risco → resposta de segurança fixa e safety_flag (sem chamar o LLM)', async () => {
    const mock = createMockLlm([]);
    ctx.app.get(LlmRegistry).override({ coach: mock });
    const out = sendCoachMessageResponseSchema.parse(
      (await chat.post('/v1/coach/messages').send({ text: 'Estou com dor no peito irradiando pro braço esquerdo' })).body,
    );
    expect(mock.calls).toHaveLength(0);
    expect(out.messages[1]!.safety).toBe('urgent');
    expect(out.messages[1]!.content).toMatch(/192|SAMU|emergência/i);
    const o = await owner(chatUserId);
    const flags = await testDb.db.select().from(safetyFlags).where(eq(safetyFlags.userId, o.userId));
    expect(flags).toHaveLength(1);
    expect(flags[0]!.severity).toBe('urgent');
  });
});

describe('onda 2: scheduler', () => {
  it('tick é idempotente por janela (relógio injetado)', async () => {
    await drain();
    const scheduler = ctx.app.get(SchedulerService);
    const u = await registerUser(ctx.app, 'Eva');
    await u.agent.put('/v1/profile').send(sampleInterview);
    const notOnboarded = await registerUser(ctx.app, 'Fabio');
    const o = await owner(u.me.id);
    await testDb.db.insert(sessions).values({ ...o, tokenHash: 'f'.repeat(64), expiresAt: new Date(Date.now() - DAY) });

    // Domingo 27/12/2026 20:30 em São Paulo (23:30Z): varredura + revisão semanal
    const sunday = new Date('2026-12-27T23:30:00Z');
    const r1 = await scheduler.tick(sunday);
    expect(r1.purgedSessions).toBeGreaterThanOrEqual(1);
    const mine = (r: typeof r1) => r.ran.filter((x) => x.userId === u.me.id).map((x) => x.job).sort();
    expect(mine(r1)).toEqual(['alert_sweep:2026-12-27', 'weekly_review:2026-W52']);
    expect(r1.ran.some((x) => x.userId === notOnboarded.me.id)).toBe(false);
    expect(mine(await scheduler.tick(new Date(sunday.getTime() + 60_000)))).toEqual([]);

    // Segunda 28/12 07:30 local (10:30Z): briefing + varredura do dia; repetir não roda de novo
    const monday = new Date('2026-12-28T10:30:00Z');
    expect(mine(await scheduler.tick(monday))).toEqual(['alert_sweep:2026-12-28', 'daily_briefing:2026-12-28']);
    expect(mine(await scheduler.tick(new Date(monday.getTime() + 3600_000)))).toEqual([]);
    // 12:30 local: fora da janela do briefing
    expect(mine(await scheduler.tick(new Date('2026-12-29T15:30:00Z')))).toEqual(['alert_sweep:2026-12-29']);

    const msgs = z.array(coachMessageSchema).parse((await u.agent.get('/v1/coach/messages')).body);
    expect(msgs.filter((m) => m.trigger === 'daily_briefing')).toHaveLength(1);
    expect(msgs.filter((m) => m.trigger === 'weekly_review')).toHaveLength(1);
    expect(msgs.find((m) => m.trigger === 'daily_briefing')!.content).toMatch(/Bom dia, Eva/);
    const runs = await testDb.db.select().from(scheduledRuns).where(eq(scheduledRuns.userId, u.me.id));
    expect(runs.every((r) => r.succeeded === true && r.finishedAt !== null)).toBe(true);
    expect(await testDb.db.select().from(coachNotes).where(eq(coachNotes.userId, notOnboarded.me.id))).toHaveLength(0);
  });
});
