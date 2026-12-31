import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { decideProposalResponseSchema, todaySchema, workoutSchema } from '@linesfit/contracts';
import { coachProposals } from '@linesfit/database';
import { findExercise } from '@linesfit/engine';
import { registerUser, resetDatabase, sampleInterview, startApp, testDb, type Agent } from './helpers.js';

let app: NestExpressApplication;
let agent: Agent;
beforeAll(async () => {
  await resetDatabase();
  app = await startApp();
  agent = (await registerUser(app, 'Casa')).agent;
  await agent.put('/v1/profile').send({ ...sampleInterview, equipment: 'full_gym', hasMedicalClearance: true });
  await agent.post('/v1/plans/training/generate').send({});
});
afterAll(async () => { await app.close(); });
const today = async () => todaySchema.parse((await agent.get('/v1/today')).body);
const plan = async () => (await agent.get('/v1/plans/training/active')).body as { id: string; version: number };
const finish = async (id: string, exerciseId: string) => {
  expect((await agent.post(`/v1/workouts/${id}/sets`).send({ exerciseId, setNumber: 1, loadKg: null, repetitions: 12 })).status).toBe(200);
  expect((await agent.post(`/v1/workouts/${id}/complete`).send({ perceivedEffort: 7 })).status).toBeLessThan(300);
};

it('botão: treino do dia em casa, plano intacto, conta na rotação e fica no histórico', async () => {
  const before = await today();
  const active = await plan();
  const res = await agent.post('/v1/workouts').send({ dayKey: before.nextWorkout!.day.key, at: 'bodyweight' });
  expect(res.status).toBe(201);
  const w = workoutSchema.parse(res.body);
  expect(w.name).toContain('em casa');
  for (const e of w.plannedExercises) expect(findExercise(e.exerciseId)!.equipment).toContain('bodyweight');
  expect((await today()).nextWorkout).toMatchObject({ inProgressWorkoutId: w.id, day: { name: w.name } });
  await finish(w.id, w.plannedExercises[0]!.exerciseId);
  expect(await plan()).toMatchObject({ id: active.id, version: active.version });
  const after = await today();
  expect(after.nextWorkout!.completedToday).toBe(true);
  expect(after.nextWorkout!.day.key).not.toBe(before.nextWorkout!.day.key);
  expect((await agent.get('/v1/workouts')).body[0]).toMatchObject({ id: w.id, name: w.name, status: 'completed', totalSets: 1 });
});

it('chat: aceitar abre o treino; com outro em andamento a proposta continua pendente; extra não mexe na rotação', async () => {
  const next = (await today()).nextWorkout!.day.key;
  await agent.post('/v1/coach/messages').send({ text: 'academia fechada, faz um treino em casa pra mim hoje' });
  const [row] = await testDb.db.select().from(coachProposals);
  expect(row!.payload).toMatchObject({ type: 'today_workout', dayKey: next });

  const other = (await agent.post('/v1/workouts').send({ dayKey: next })).body as { id: string; plannedExercises: Array<{ exerciseId: string }> };
  expect((await agent.post(`/v1/coach/proposals/${row!.id}/accept`).send({})).status).toBe(409);
  await finish(other.id, other.plannedExercises[0]!.exerciseId);

  await testDb.db.update(coachProposals).set({ payload: { ...(row!.payload as object), dayKey: null, name: 'Extra em casa' } });
  const key = (await today()).nextWorkout!.day.key;
  const accepted = await agent.post(`/v1/coach/proposals/${row!.id}/accept`).send({});
  expect(accepted.status).toBeLessThan(300);
  const { workoutId, plan: changed } = decideProposalResponseSchema.parse(accepted.body);
  expect(changed).toBeNull();
  const w = workoutSchema.parse((await agent.get(`/v1/workouts/${workoutId}`)).body);
  expect(w).toMatchObject({ name: 'Extra em casa', dayKey: null, status: 'in_progress' });
  expect((await today()).nextWorkout).toMatchObject({ inProgressWorkoutId: workoutId, day: { key: '★', name: 'Extra em casa' } });
  await finish(w.id, w.plannedExercises[0]!.exerciseId);
  expect((await today()).nextWorkout!.day.key).toBe(key);
});
