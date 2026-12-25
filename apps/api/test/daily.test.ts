import { checkInSchema, mealSchema, nutritionDaySchema, progressEntrySchema } from '@linesfit/contracts';
import { eq, users } from '@linesfit/database';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localDate } from '../src/common/time.js';
import { registerUser, testDb, useTestApp, type Agent } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
let agent: Agent;
let userId: string;

beforeAll(async () => {
  const u = await registerUser(ctx.app, 'Dia');
  agent = u.agent;
  userId = u.me.id;
});

describe('check-in diário', () => {
  it('sem check-in hoje → null', async () => {
    const res = await agent.get('/v1/checkins/today');
    expect(res.status).toBe(200);
    expect(res.body).toBeNull();
  });

  it('reenvio no mesmo dia local atualiza (upsert)', async () => {
    const first = checkInSchema.parse((await agent.post('/v1/checkins').send({ sleepQuality: 2, energy: 2, soreness: 4, painLocations: ['knee'] })).body);
    expect(first.date).toBe(localDate('America/Sao_Paulo'));
    expect(first.stress).toBe(3); // default
    expect(first.sleepHours).toBeUndefined();

    const res = await agent.post('/v1/checkins').send({ sleepQuality: 4, sleepHours: 7.5, energy: 4, soreness: 2, notes: 'melhor' });
    expect(res.status).toBe(201);
    const second = checkInSchema.parse(res.body);
    expect(second.id).toBe(first.id);
    expect(second).toMatchObject({ sleepQuality: 4, sleepHours: 7.5, energy: 4, painLocations: [], notes: 'melhor' });

    const today = checkInSchema.parse((await agent.get('/v1/checkins/today')).body);
    expect(today.id).toBe(first.id);
    expect(today.sleepQuality).toBe(4);
  });
});

describe('refeições e nutrição do dia (fuso do usuário)', () => {
  // 01:30Z do dia 10 = 22:30 do dia 9 em São Paulo (UTC-3)
  const eatenAt = '2026-03-10T01:30:00.000Z';
  let mealId: string;

  it('calcula totais a partir dos itens', async () => {
    const res = await agent.post('/v1/meals').send({
      eatenAt, mealType: 'dinner',
      items: [
        { name: 'Arroz', foodId: 'rice_white', grams: 150, energyKcal: 192.3, proteinGrams: 3.8, carbohydrateGrams: 42.1, fatGrams: 0.3 },
        { name: 'Frango grelhado', portionDescription: '1 filé', energyKcal: 250, proteinGrams: 46.6, carbohydrateGrams: 0, fatGrams: 6, confidence: 'moderate' },
      ],
    });
    expect(res.status).toBe(201);
    const meal = mealSchema.parse(res.body);
    mealId = meal.id;
    expect(meal.source).toBe('manual');
    expect(meal.energyKcal).toBe(442.3);
    expect(meal.proteinGrams).toBe(50.4);
    expect(meal.carbohydrateGrams).toBe(42.1);
    expect(meal.fatGrams).toBe(6.3);
    expect(meal.items[0]).toMatchObject({ name: 'Arroz', foodId: 'rice_white', grams: 150, portionDescription: '', confidence: 'high' });
    expect(meal.items[1]).not.toHaveProperty('foodId');
    expect(meal.items[1]!.confidence).toBe('moderate');
  });

  it('agrupa pelo dia local do usuário', async () => {
    await agent.post('/v1/meals').send({
      eatenAt: '2026-03-09T14:00:00.000Z', mealType: 'lunch',
      items: [{ name: 'Ovo', energyKcal: 100, proteinGrams: 10, carbohydrateGrams: 1, fatGrams: 7 }],
    });
    const day9 = nutritionDaySchema.parse((await agent.get('/v1/nutrition/day?date=2026-03-09')).body);
    expect(day9.date).toBe('2026-03-09');
    expect(day9.meals.map((m) => m.mealType)).toEqual(['lunch', 'dinner']);
    expect(day9.totals).toEqual({ energyKcal: 542.3, proteinGrams: 60.4, carbohydrateGrams: 43.1, fatGrams: 13.3 });
    expect(day9.targets).toBeNull();

    const day10 = nutritionDaySchema.parse((await agent.get('/v1/nutrition/day?date=2026-03-10')).body);
    expect(day10.meals).toHaveLength(0);
    expect(day10.totals.energyKcal).toBe(0);

    // Mesmo instante em Tóquio (UTC+9) cai no dia 10
    await testDb.db.update(users).set({ timezone: 'Asia/Tokyo' }).where(eq(users.id, userId));
    const tokyo10 = nutritionDaySchema.parse((await agent.get('/v1/nutrition/day?date=2026-03-10')).body);
    expect(tokyo10.meals.map((m) => m.id)).toEqual([mealId]);
    await testDb.db.update(users).set({ timezone: 'America/Sao_Paulo' }).where(eq(users.id, userId));
  });

  it('sem data usa hoje local; metas null', async () => {
    const res = await agent.get('/v1/nutrition/day');
    expect(nutritionDaySchema.parse(res.body).date).toBe(localDate('America/Sao_Paulo'));
    const targets = await agent.get('/v1/nutrition/targets');
    expect(targets.status).toBe(200);
    expect(targets.body).toBeNull();
  });

  it('refeição no futuro → 400', async () => {
    const res = await agent.post('/v1/meals').send({
      eatenAt: new Date(Date.now() + 3600_000).toISOString(), mealType: 'snack',
      items: [{ name: 'Maçã', energyKcal: 52, proteinGrams: 0.3, carbohydrateGrams: 14, fatGrams: 0.2 }],
    });
    expect(res.status).toBe(400);
  });

  it('apaga refeição', async () => {
    expect((await agent.delete(`/v1/meals/${mealId}`)).status).toBe(204);
    expect((await agent.delete(`/v1/meals/${mealId}`)).status).toBe(404);
    const day9 = nutritionDaySchema.parse((await agent.get('/v1/nutrition/day?date=2026-03-09')).body);
    expect(day9.meals).toHaveLength(1);
  });
});

describe('progresso corporal', () => {
  it('registra e lista (mais recentes primeiro)', async () => {
    const a = await agent.post('/v1/progress').send({ recordedAt: '2026-01-01T10:00:00-03:00', weightKg: 70, measurements: { waistCm: 80 } });
    expect(a.status).toBe(201);
    const entry = progressEntrySchema.parse(a.body);
    expect(entry.recordedAt).toBe('2026-01-01T13:00:00.000Z');
    expect(entry.measurements).toEqual({ waistCm: 80 });
    expect(entry.notes).toBeNull();

    await agent.post('/v1/progress').send({ weightKg: 69.4, notes: 'em jejum' });
    const list = z.array(progressEntrySchema).parse((await agent.get('/v1/progress')).body);
    expect(list.map((p) => p.weightKg)).toEqual([69.4, 70]);
  });

  it('entrada vazia → 400', async () => {
    expect((await agent.post('/v1/progress').send({})).status).toBe(400);
  });
});
