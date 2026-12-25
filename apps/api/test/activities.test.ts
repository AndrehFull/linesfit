import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { exportSchema, todaySchema, type Activity } from '@linesfit/contracts';
import { coachProposals, users, eq } from '@linesfit/database';
import { registerUser, resetDatabase, sampleInterview, startApp, testDb, type Agent } from './helpers.js';

let app: NestExpressApplication;
let agent: Agent;
let other: Agent;
beforeAll(async () => {
  await resetDatabase();
  app = await startApp();
  agent = (await registerUser(app, 'Corre')).agent;
  other = (await registerUser(app, 'Outra')).agent;
  await agent.put('/v1/profile').send({ ...sampleInterview, equipment: 'full_gym', hasMedicalClearance: true });
  await agent.post('/v1/plans/training/generate').send({});
});
afterAll(async () => { await app.close(); });
const today = async () => todaySchema.parse((await agent.get('/v1/today')).body);

it('registrar corrida sobe a meta do dia em todo lugar; apagar volta; só o dono mexe', async () => {
  const before = await today();
  const base = before.nutrition.targets!.energyKcal;
  const created = await agent.post('/v1/activities').send({ kind: 'run', minutes: 40, distanceKm: 7, intensity: 'moderate' });
  expect(created.status).toBe(201);
  const activity = created.body as Activity;
  expect(activity).toMatchObject({ date: before.date, distanceKm: 7 });

  const after = await today();
  const bonus = after.nutrition.activityBonusKcal;
  expect(bonus).toBeGreaterThan(100);
  expect(after.nutrition.targets!.energyKcal).toBe(base + bonus);
  expect(after.activities).toHaveLength(1);
  expect(after.nextWorkout!.cardio).toBeNull();
  expect((await agent.get(`/v1/nutrition/day?date=${before.date}`)).body.targets.energyKcal).toBe(base + bonus);
  // a meta salva não muda
  expect((await agent.get('/v1/nutrition/targets')).body.energyKcal).toBe(base);
  expect(exportSchema.parse((await agent.get('/v1/account/export')).body).activities).toHaveLength(1);

  expect((await other.get('/v1/activities')).body).toEqual([]);
  expect((await other.delete(`/v1/activities/${activity.id}`)).status).toBe(404);
  expect((await agent.delete(`/v1/activities/${activity.id}`)).status).toBe(204);
  expect((await today()).nutrition.targets!.energyKcal).toBe(base);
});

it('recusa futuro, velocidade impossível e tempo zero', async () => {
  const bad = (b: object) => agent.post('/v1/activities').send({ kind: 'run', minutes: 30, intensity: 'light', ...b }).then((r) => r.status);
  expect(await bad({ date: '2999-01-01' })).toBe(400);
  expect(await bad({ distanceKm: 50 })).toBe(400);
  expect(await bad({ minutes: 0 })).toBe(400);
});

it('contar ao coach vira proposta; aceitar registra uma vez', async () => {
  const me = (await agent.get('/v1/auth/me')).body as { id: string };
  const sent = await agent.post('/v1/coach/messages').send({ text: 'corri 5 km em 30 min hoje' });
  expect(sent.status).toBeLessThan(300);
  const [p] = await testDb.db.select().from(coachProposals).innerJoin(users, eq(users.id, coachProposals.userId)).where(eq(users.id, me.id));
  expect(p!.coach_proposals.payload).toMatchObject({ type: 'log_activity', kind: 'run', minutes: 30, distanceKm: 5 });
  expect((await agent.get('/v1/activities')).body).toEqual([]);
  const id = p!.coach_proposals.id;
  expect((await agent.post(`/v1/coach/proposals/${id}/accept`).send({})).status).toBeLessThan(300);
  expect((await agent.post(`/v1/coach/proposals/${id}/accept`).send({})).status).toBe(409);
  expect((await agent.get('/v1/activities')).body).toHaveLength(1);
});
