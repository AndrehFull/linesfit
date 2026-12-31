import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { exportSchema, nutritionDaySchema, nutritionWeekSchema, todaySchema, type CoachProposal } from '@linesfit/contracts';
import { createMockLlm } from '@linesfit/engine';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { registerUser, resetDatabase, sampleInterview, startApp, type Agent } from './helpers.js';

let app: NestExpressApplication;
let agent: Agent;
let other: Agent;
let today: string;
const plus = (n: number) => new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
beforeAll(async () => {
  await resetDatabase();
  app = await startApp();
  agent = (await registerUser(app, 'Faz')).agent;
  other = (await registerUser(app, 'Outra')).agent;
  for (const a of [agent, other]) {
    await a.put('/v1/profile').send({ ...sampleInterview, equipment: 'full_gym', mealsPerDay: 4, dietaryRestrictions: '', hasMedicalClearance: true });
    await a.post('/v1/plans/training/generate').send({});
  }
  today = todaySchema.parse((await agent.get('/v1/today')).body).date;
});
afterEach(() => app.get(LlmRegistry).override({ coach: null }));
afterAll(async () => { await app.close(); });

/** o modelo chama uma ferramenta; devolve o que ela respondeu e as propostas criadas */
async function tool(name: string, args: object, a = agent): Promise<{ result: Record<string, any>; proposals: CoachProposal[] }> {
  const llm = createMockLlm([{ toolCalls: [{ id: 'x', name, arguments: JSON.stringify(args) }] }, { content: 'Certo.' }] as never);
  app.get(LlmRegistry).override({ coach: llm });
  const r = await a.post('/v1/coach/messages').send({ text: 'pedido' });
  expect(r.body.mode).toBe('llm');
  const reply = llm.calls[1]!.messages.filter((m) => m.role === 'tool').at(-1)!;
  return { result: JSON.parse(reply.content as string), proposals: r.body.proposals };
}
const accept = (id: string, a = agent) => a.post(`/v1/coach/proposals/${id}/accept`).send({});
const week = async (a = agent) => nutritionWeekSchema.parse((await a.get('/v1/nutrition/week')).body).days;
const dinner = async (n: number, a = agent) => (await week(a))[n]!.slots.find((s) => s.mealType === 'dinner')!;
const omelet = (when: string) => ({ title: 'Jantar: omelete', rationale: 'Você pediu', changes: [{ mealType: 'dinner', when, title: 'Omelete com pão', foods: [{ name: 'omelete' }, { name: 'pão francês' }] }] });

it('troca de um dia: só muda depois do aceite, só naquele dia e só para quem pediu', async () => {
  const { result, proposals } = await tool('change_menu', omelet(plus(2)));
  expect(result).toMatchObject({ ok: true });
  expect((await dinner(2)).custom).toBeFalsy();
  expect((await accept(proposals[0]!.id, other)).status).toBe(404);
  expect((await accept(proposals[0]!.id)).status).toBeLessThan(300);
  const d = await dinner(2);
  expect(d).toMatchObject({ custom: { scope: 'day' } });
  expect(d.options[0]).toMatchObject({ title: 'Omelete com pão' });
  expect((await dinner(3)).custom).toBeFalsy();
  expect((await dinner(2, other)).custom).toBeFalsy();
  const { result: menu } = await tool('get_menu', { days: 3 });
  expect(menu.days[2].meals.find((m: { meal: string }) => m.meal === 'dinner')).toMatchObject({ custom: 'day', title: 'Omelete com pão' });
  expect((await other.delete(`/v1/nutrition/menu-changes/${d.custom!.id}`)).status).toBe(404);
  expect((await agent.delete(`/v1/nutrition/menu-changes/${d.custom!.id}`)).status).toBe(204);
  expect((await dinner(2)).custom).toBeFalsy();
});

it('refeição fixa, refeições por dia, trocar de novo e voltar ao automático', async () => {
  await accept((await tool('change_menu', omelet('always'))).proposals[0]!.id);
  const again = { ...omelet('always'), mealsPerDay: 5 };
  again.changes[0]!.title = 'Outra omelete';
  await accept((await tool('change_menu', again)).proposals[0]!.id);
  const days = await week();
  expect(days[1]!.slots).toHaveLength(5);
  expect((await dinner(4)).options[0]!.title).toBe('Outra omelete');
  expect(exportSchema.parse((await agent.get('/v1/account/export')).body).menuChanges).toHaveLength(1);
  await accept((await tool('change_menu', { title: 'Voltar', rationale: 'Pediu', resets: [{ mealType: 'all', when: 'all' }] })).proposals[0]!.id);
  expect((await dinner(4)).custom).toBeFalsy();
  expect((await tool('change_menu', { title: 'Voltar', rationale: 'Pediu', resets: [{ mealType: 'all', when: 'all' }] })).result.ok).toBe(false);
});

it('histórico de refeições e apagar com confirmação', async () => {
  const at = (n: number) => new Date(Date.parse(`${plus(n)}T15:00:00Z`)).toISOString();
  const item = (name: string) => ({ name, energyKcal: 500, proteinGrams: 20, carbohydrateGrams: 60, fatGrams: 15 });
  const ids: string[] = [];
  for (const [n, name] of [[-1, 'Pizza'], [-2, 'Arroz'], [-20, 'Pizza de calabresa']] as const) ids.push((await agent.post('/v1/meals').send({ mealType: 'lunch', eatenAt: at(n), items: [item(name)] })).body.id);
  await other.post('/v1/meals').send({ mealType: 'lunch', eatenAt: at(-1), items: [item('Pizza')] });
  expect((await tool('get_meal_history', {})).result).toMatchObject({ daysLogged: 2, avgKcal: 500 });
  const pizza = (await tool('get_meal_history', { food: 'pizza' })).result;
  expect(pizza.times).toBe(2);
  expect((await tool('get_meal_history', { from: plus(-300) })).result.ok).toBe(false);
  expect((await tool('delete_meal', { mealId: ids[0] }, other)).result.ok).toBe(false);
  const { proposals } = await tool('delete_meal', { mealId: ids[0] });
  const meals = async () => nutritionDaySchema.parse((await agent.get(`/v1/nutrition/day?date=${plus(-1)}`)).body).meals;
  expect(await meals()).toHaveLength(1);
  expect((await accept(proposals[0]!.id)).status).toBeLessThan(300);
  expect(await meals()).toHaveLength(0);
});

it('peso: registra, corrige no mesmo dia e estranha um erro de digitação', async () => {
  const list = async () => (await agent.get('/v1/progress')).body as Array<{ weightKg: number; measurements: object }>;
  await tool('log_progress', { weightKg: 81.2, date: plus(-1) });
  expect((await tool('log_progress', { weightKg: 181 })).result.error).toContain('81.2');
  expect(await list()).toHaveLength(1);
  await tool('log_progress', { weightKg: 81 });
  expect((await tool('log_progress', { weightKg: 80.8, measurements: { waistCm: 88 } })).result).toMatchObject({ ok: true, updated: true });
  const l = await list();
  expect(l).toHaveLength(2);
  expect(l[0]).toMatchObject({ weightKg: 80.8, measurements: { waistCm: 88 } });
});

it('check-in: pede o que falta e depois corrige só o que mudou', async () => {
  expect((await tool('log_check_in', { sleepQuality: 1 })).result.error).toContain('energia');
  expect((await agent.get('/v1/checkins/today')).body).toBeNull();
  await tool('log_check_in', { sleepQuality: 1, energy: 2, soreness: 3 });
  await tool('log_check_in', { energy: 4 });
  expect((await agent.get('/v1/checkins/today')).body).toMatchObject({ sleepQuality: 1, energy: 4, soreness: 3 });
});

it('treino já feito: entra no histórico uma vez só', async () => {
  const w = { date: plus(-1), name: 'Peito em casa', exercises: [{ exerciseId: 'barbell-bench-press', sets: [{ loadKg: 60, repetitions: 10 }, { loadKg: 60, repetitions: 9 }] }] };
  expect((await tool('log_workout', { ...w, exercises: [{ ...w.exercises[0], exerciseId: 'nao-existe' }] })).result.ok).toBe(false);
  const { proposals } = await tool('log_workout', w);
  expect((await accept(proposals[0]!.id)).status).toBeLessThan(300);
  const list = (await agent.get('/v1/workouts')).body as Array<{ name: string; status: string; totalSets: number }>;
  expect(list).toHaveLength(1);
  expect(list[0]).toMatchObject({ name: 'Peito em casa', status: 'completed', totalSets: 2 });
  const again = await tool('log_workout', { ...w, name: 'De novo' });
  expect((await accept(again.proposals[0]!.id)).status).toBe(409);
});

it('cancelar treino: só o que está aberto, só depois do aceite e nunca um concluído', async () => {
  expect((await tool('cancel_workout', {})).result.error).toContain('não há treino em andamento');
  const start = async () => (await agent.post('/v1/workouts').send({ dayKey: 'A' })).body as { id: string; name: string; plannedExercises: Array<{ exerciseId: string }> };
  const w = await start();
  await agent.post(`/v1/workouts/${w.id}/sets`).send({ exerciseId: w.plannedExercises[0]!.exerciseId, setNumber: 1, loadKg: 40, repetitions: 10, rpe: null });
  expect((await tool('cancel_workout', {}, other)).result.ok).toBe(false);
  const { result, proposals } = await tool('cancel_workout', {});
  expect(result).toMatchObject({ ok: true, name: w.name, setsLogged: 1 });
  expect((await agent.get(`/v1/workouts/${w.id}`)).status).toBe(200);
  expect((await accept(proposals[0]!.id)).status).toBeLessThan(300);
  expect((await agent.get(`/v1/workouts/${w.id}`)).status).toBe(404);

  const again = await start();
  const late = (await tool('cancel_workout', {})).proposals[0]!;
  await agent.post(`/v1/workouts/${again.id}/complete`).send({ perceivedEffort: 7, notes: '' });
  expect((await accept(late.id)).status).toBe(409);
  expect((await agent.get(`/v1/workouts/${again.id}`)).body.status).toBe('completed');
});
