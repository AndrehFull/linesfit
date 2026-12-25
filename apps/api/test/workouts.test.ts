import { exerciseSchema, meSchema, workoutSetSchema, profileSchema, trainingPlanSchema, workoutSchema, workoutSummarySchema, type Workout } from '@linesfit/contracts';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertActivePlan, registerUser, sampleInterview, useTestApp, type Agent } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
let agent: Agent;
let userId: string;

beforeAll(async () => {
  const u = await registerUser(ctx.app, 'Treino');
  agent = u.agent;
  userId = u.me.id;
});

describe('profile → plano → treino', () => {
  it('perfil começa vazio e versiona a cada PUT; marca onboarding', async () => {
    const empty = await agent.get('/v1/profile');
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ interview: null, version: null, updatedAt: null });

    const v1 = await agent.put('/v1/profile').send(sampleInterview);
    expect(v1.status).toBe(200);
    const p1 = profileSchema.parse(v1.body);
    expect(p1.version).toBe(1);
    expect(p1.interview?.preferredExercises).toEqual([]); // defaults aplicados
    expect(p1.interview?.mealsPerDay).toBe(4);

    const v2 = await agent.put('/v1/profile').send({ ...sampleInterview, weightKg: 65 });
    expect(profileSchema.parse(v2.body).version).toBe(2);
    expect((await agent.get('/v1/profile')).body.interview.weightKg).toBe(65);

    const me = meSchema.parse((await agent.get('/v1/auth/me')).body);
    expect(me.onboardingCompleted).toBe(true);
  });

  it('consentimento é registrado', async () => {
    const res = await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
  });

  it('sem plano ativo: active = null e iniciar treino → 409', async () => {
    const active = await agent.get('/v1/plans/training/active');
    expect(active.status).toBe(200);
    expect(active.body).toBeNull();
    expect((await agent.post('/v1/workouts').send({ dayKey: 'A' })).status).toBe(409);
  });

  it('exercícios: catálogo do engine', async () => {
    const res = await agent.get('/v1/exercises');
    expect(res.status).toBe(200);
    expect(z.array(exerciseSchema).parse(res.body).length).toBeGreaterThan(20);
  });

  let workout: Workout;

  it('com plano ativo: lista/ativo e inicia treino com snapshot', async () => {
    const plan = await insertActivePlan(userId);
    const active = trainingPlanSchema.parse((await agent.get('/v1/plans/training/active')).body);
    expect(active.id).toBe(plan.id);
    const list = z.array(trainingPlanSchema).parse((await agent.get('/v1/plans/training')).body);
    expect(list).toHaveLength(1);

    expect((await agent.post('/v1/workouts').send({ dayKey: 'Z' })).status).toBe(400);

    const res = await agent.post('/v1/workouts').send({ dayKey: 'A' });
    expect(res.status).toBe(201);
    workout = workoutSchema.parse(res.body);
    expect(workout.status).toBe('in_progress');
    expect(workout.planId).toBe(plan.id);
    expect(workout.dayKey).toBe('A');
    expect(workout.name).toBe('Peito e tríceps');
    expect(workout.plannedExercises.map((e) => e.exerciseId)).toEqual(['bench_press', 'triceps_pushdown']);
    expect(workout.suggestions.map((x) => x.exerciseId)).toEqual(['bench_press', 'triceps_pushdown']);
    expect(workout.suggestions[0]!.lastPerformance).toBeNull();
    expect(workout.sets).toEqual([]);
  });

  it('iniciar de novo o mesmo dia devolve o mesmo treino (200); outro dia → 409', async () => {
    const again = await agent.post('/v1/workouts').send({ dayKey: 'A' });
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(workout.id);
    expect((await agent.post('/v1/workouts').send({ dayKey: 'B' })).status).toBe(409);
  });

  it('registra séries com upsert por exercício+série', async () => {
    let res = await agent.post(`/v1/workouts/${workout.id}/sets`).send({ exerciseId: 'bench_press', setNumber: 1, loadKg: 40, repetitions: 10, rpe: 7 });
    expect(res.status).toBe(200);
    const firstSet = workoutSetSchema.parse(res.body);
    res = await agent.post(`/v1/workouts/${workout.id}/sets`).send({ exerciseId: 'bench_press', setNumber: 2, loadKg: 40, repetitions: 9 });
    res = await agent.post(`/v1/workouts/${workout.id}/sets`).send({ exerciseId: 'triceps_pushdown', setNumber: 1, loadKg: 20, repetitions: 12, rpe: 8 });
    // upsert: corrige a série 1 do supino (mesmo id)
    res = await agent.post(`/v1/workouts/${workout.id}/sets`).send({ exerciseId: 'bench_press', setNumber: 1, loadKg: 42.5, repetitions: 8, rpe: 8 });
    expect(workoutSetSchema.parse(res.body)).toMatchObject({ id: firstSet.id, loadKg: 42.5 });
    const w = workoutSchema.parse((await agent.get(`/v1/workouts/${workout.id}`)).body);
    expect(w.sets).toHaveLength(3);
    const first = w.sets.find((s) => s.exerciseId === 'bench_press' && s.setNumber === 1)!;
    expect(first).toMatchObject({ loadKg: 42.5, repetitions: 8, rpe: 8, exerciseName: 'Supino reto', position: 0 });
    expect(w.sets.find((s) => s.setNumber === 2)!.rpe).toBeNull();
    expect(w.sets.find((s) => s.exerciseId === 'triceps_pushdown')!.position).toBe(1);
    // ordenado por posição, depois série
    expect(w.sets.map((s) => `${s.exerciseId}#${s.setNumber}`)).toEqual(['bench_press#1', 'bench_press#2', 'triceps_pushdown#1']);
  });

  it('exercício fora do plano entra no fim; delete de série', async () => {
    const res = await agent.post(`/v1/workouts/${workout.id}/sets`).send({ exerciseId: 'my_custom_move', setNumber: 1, loadKg: null, repetitions: 10 });
    const extra = workoutSetSchema.parse(res.body);
    expect(extra).toMatchObject({ position: 2, exerciseName: 'my_custom_move', loadKg: null });

    expect((await agent.delete(`/v1/workouts/${workout.id}/sets/${extra.id}`)).status).toBe(204);
    const w = workoutSchema.parse((await agent.get(`/v1/workouts/${workout.id}`)).body);
    expect(w.sets.some((s) => s.exerciseId === 'my_custom_move')).toBe(false);
    expect((await agent.delete(`/v1/workouts/${workout.id}/sets/${extra.id}`)).status).toBe(404);
  });

  it('conclui o treino; concluir de novo → 409', async () => {
    const res = await agent.post(`/v1/workouts/${workout.id}/complete`).send({ perceivedEffort: 8, notes: 'Bom treino' });
    expect(res.status).toBe(200);
    const w = workoutSchema.parse(res.body);
    expect(w.status).toBe('completed');
    expect(w.completedAt).not.toBeNull();
    expect(w.perceivedEffort).toBe(8);
    expect(w.notes).toBe('Bom treino');
    expect((await agent.post(`/v1/workouts/${workout.id}/complete`).send({ perceivedEffort: 8 })).status).toBe(409);
  });

  it('lista resumos com total de séries e volume; GET por id', async () => {
    const started = await agent.post('/v1/workouts').send({ dayKey: 'B' });
    expect(started.status).toBe(201);

    const res = await agent.get('/v1/workouts');
    expect(res.status).toBe(200);
    const list = z.array(workoutSummarySchema).parse(res.body);
    expect(list).toHaveLength(2);
    expect(list[0]!.dayKey).toBe('B'); // mais recente primeiro
    const done = list.find((x) => x.id === workout.id)!;
    expect(done.totalSets).toBe(3);
    expect(done.volumeKg).toBe(42.5 * 8 + 40 * 9 + 20 * 12);

    const completedOnly = await agent.get('/v1/workouts?status=completed&limit=10');
    expect(completedOnly.body).toHaveLength(1);

    const one = workoutSchema.parse((await agent.get(`/v1/workouts/${workout.id}`)).body);
    expect(one.sets).toHaveLength(3);
  });
});
