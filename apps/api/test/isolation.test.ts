import { coachNotes, coachProposals, coachMessages } from '@linesfit/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CoachEventsService } from '../src/coach/coach-events.service.js';
import { HistoryService } from '../src/history/history.service.js';
import { insertActivePlan, registerUser, sampleInterview, testDb, userRow, useTestApp, type Agent } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
let a: Agent;
let b: Agent;
let aUserId: string;
let bUserId: string;
const ids = {} as { workout: string; set: string; meal: string; note: string; proposal: string; message: string };

beforeAll(async () => {
  const ua = await registerUser(ctx.app, 'Alice');
  const ub = await registerUser(ctx.app, 'Bruno');
  a = ua.agent; b = ub.agent; aUserId = ua.me.id; bUserId = ub.me.id;

  // Dados completos do usuário A
  await a.put('/v1/profile').send(sampleInterview);
  await insertActivePlan(aUserId);
  const w = await a.post('/v1/workouts').send({ dayKey: 'A' });
  ids.workout = w.body.id;
  const s = await a.post(`/v1/workouts/${ids.workout}/sets`).send({ exerciseId: 'bench_press', setNumber: 1, loadKg: 50, repetitions: 8 });
  ids.set = s.body.id;
  const m = await a.post('/v1/meals').send({ mealType: 'lunch', items: [{ name: 'Feijão', energyKcal: 100, proteinGrams: 6, carbohydrateGrams: 14, fatGrams: 0.5 }] });
  ids.meal = m.body.id;
  await a.post('/v1/checkins').send({ sleepQuality: 3, energy: 3, soreness: 3 });
  await a.post('/v1/progress').send({ weightKg: 64 });

  const ua2 = await userRow(aUserId);
  const owner = { tenantId: ua2.tenantId, userId: ua2.id };
  ids.note = (await testDb.db.insert(coachNotes).values({ ...owner, category: 'goal', content: 'Quer correr 10k' }).returning())[0]!.id;
  ids.proposal = (await testDb.db.insert(coachProposals).values({ ...owner, kind: 'deload', title: 'Deload', rationale: 'x', payload: { type: 'deload' } }).returning())[0]!.id;
  await ctx.app.get(CoachEventsService).drain();
  ids.message = (await testDb.db.insert(coachMessages).values({ ...owner, role: 'coach', trigger: 'daily_briefing', content: 'Oi Alice' }).returning())[0]!.id;
});

describe('isolamento entre tenants', () => {
  it('tenants diferentes', async () => {
    expect((await userRow(aUserId)).tenantId).not.toBe((await userRow(bUserId)).tenantId);
  });

  it('B não lê nada de A', async () => {
    expect((await b.get('/v1/profile')).body.interview).toBeNull();
    expect((await b.get('/v1/plans/training/active')).body).toBeNull();
    expect((await b.get('/v1/plans/training')).body).toEqual([]);
    expect((await b.get('/v1/workouts')).body).toEqual([]);
    expect((await b.get(`/v1/workouts/${ids.workout}`)).status).toBe(404);
    expect((await b.get('/v1/checkins/today')).body).toBeNull();
    expect((await b.get('/v1/progress')).body).toEqual([]);
    expect((await b.get('/v1/nutrition/day')).body.meals).toEqual([]);
    expect((await b.get('/v1/coach/messages')).body).toEqual([]);
    expect((await b.get('/v1/coach/notes')).body).toEqual([]);
    expect((await b.get('/v1/coach/proposals')).body).toEqual([]);
    expect((await b.get(`/v1/coach/messages?before=${ids.message}`)).status).toBe(404);
  });

  it('B não edita nada de A (404)', async () => {
    expect((await b.post(`/v1/workouts/${ids.workout}/sets`).send({ exerciseId: 'bench_press', setNumber: 1, loadKg: 999, repetitions: 1 })).status).toBe(404);
    expect((await b.delete(`/v1/workouts/${ids.workout}/sets/${ids.set}`)).status).toBe(404);
    expect((await b.post(`/v1/workouts/${ids.workout}/complete`).send({ perceivedEffort: 5 })).status).toBe(404);
    expect((await b.delete(`/v1/meals/${ids.meal}`)).status).toBe(404);
    expect((await b.delete(`/v1/coach/notes/${ids.note}`)).status).toBe(404);
    expect((await b.post(`/v1/coach/proposals/${ids.proposal}/reject`)).status).toBe(404);
    const read = await b.post('/v1/coach/messages/read').send({ ids: [ids.message] });
    expect(read.body).toEqual({ updated: 0 });
    // B não inicia treino com o plano de A
    expect((await b.post('/v1/workouts').send({ dayKey: 'A' })).status).toBe(409);
  });

  it('dados de A continuam intactos', async () => {
    const w = (await a.get(`/v1/workouts/${ids.workout}`)).body;
    expect(w.status).toBe('in_progress');
    expect(w.sets).toHaveLength(1);
    expect(w.sets[0].loadKg).toBe(50);
    expect((await a.get('/v1/nutrition/day')).body.meals).toHaveLength(1);
    expect((await a.get('/v1/coach/notes')).body).toHaveLength(1);
    expect((await a.get('/v1/coach/proposals?status=pending')).body).toHaveLength(1);
    const msgs = (await a.get('/v1/coach/messages')).body as Array<{ id: string; readAt: string | null }>;
    expect(msgs.find((m) => m.id === ids.message)!.readAt).toBeNull();
  });

  it('export de B não contém nada de A', async () => {
    const res = await b.get('/v1/account/export');
    expect(res.status).toBe(200);
    for (const key of ['plans', 'workouts', 'progress', 'checkIns', 'meals', 'coachMessages', 'coachNotes', 'proposals']) {
      expect(res.body[key], key).toEqual([]);
    }
  });

  it('HistoryService monta HistoryInput escopado (ponto de integração da onda 2)', async () => {
    const history = ctx.app.get(HistoryService);
    const aUser = await userRow(aUserId);
    const input = await history.load({ userId: aUser.id, tenantId: aUser.tenantId, timezone: aUser.timezone, sessionId: 'test' });
    expect(input).not.toBeNull();
    expect(input!.timezone).toBe('America/Sao_Paulo');
    expect(input!.interview.goal).toBe('hypertrophy');
    expect(input!.activePlan?.content.split).toBe('ABC');
    expect(input!.workouts).toHaveLength(1);
    expect(input!.meals).toHaveLength(1);
    expect(input!.checkIns).toHaveLength(1);
    expect(input!.progress).toHaveLength(1);
    expect(input!.nutritionTargets).toBeNull();

    const bUser = await userRow(bUserId);
    expect(await history.load({ userId: bUser.id, tenantId: bUser.tenantId, timezone: bUser.timezone, sessionId: 'test' })).toBeNull();
    // tenant trocado não vaza dados
    const forged = await history.load({ userId: aUser.id, tenantId: bUser.tenantId, timezone: 'UTC', sessionId: 'test' });
    expect(forged).toBeNull();
  });
});
