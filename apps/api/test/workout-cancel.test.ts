import { afterAll, beforeAll, expect, it } from 'vitest';
import { insertActivePlan, registerUser, sampleInterview, useTestApp } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });

it('cancelar apaga só o treino em andamento do próprio usuário e libera começar outro', async () => {
  const { agent, me } = await registerUser(ctx.app, 'Cancela');
  const other = await registerUser(ctx.app, 'Outro');
  await agent.put('/v1/profile').send(sampleInterview);
  await insertActivePlan(me.id);

  const w = (await agent.post('/v1/workouts').send({ dayKey: 'A' })).body;
  const set = await agent.post(`/v1/workouts/${w.id}/sets`).send({ exerciseId: w.plannedExercises[0].exerciseId, setNumber: 1, loadKg: 40, repetitions: 10, rpe: null });
  expect(set.status).toBe(200);

  expect((await other.agent.delete(`/v1/workouts/${w.id}`)).status).toBe(404);
  expect((await agent.get(`/v1/workouts/${w.id}`)).status).toBe(200);

  expect((await agent.delete(`/v1/workouts/${w.id}`)).status).toBe(204);
  expect((await agent.get(`/v1/workouts/${w.id}`)).status).toBe(404);
  expect((await agent.delete(`/v1/workouts/${w.id}`)).status).toBe(404);

  const next = await agent.post('/v1/workouts').send({ dayKey: 'B' });
  expect(next.status).toBe(201);
  expect((await agent.post(`/v1/workouts/${next.body.id}/complete`).send({ perceivedEffort: 7, notes: '' })).status).toBe(200);
  expect((await agent.delete(`/v1/workouts/${next.body.id}`)).status).toBe(409);
  expect((await agent.get(`/v1/workouts/${next.body.id}`)).status).toBe(200);
});
