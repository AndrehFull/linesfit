import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mealAnalysisSchema, nutritionMenuSchema } from '@linesfit/contracts';
import { CoachEventsService } from '../src/coach/coach-events.service.js';
import { registerUser, resetDatabase, sampleInterview, startApp, type Agent } from './helpers.js';

let app: NestExpressApplication;
let agent: Agent;
const menu = async (a: Agent) => nutritionMenuSchema.parse((await a.get('/v1/nutrition/menu')).body);

beforeAll(async () => {
  await resetDatabase();
  app = await startApp();
  agent = (await registerUser(app, 'Bia')).agent;
});
afterAll(async () => { await app.close(); });

describe('cardápio e registro rápido', () => {
  it('exige sessão e fica vazio sem entrevista', async () => {
    const { default: request } = await import('supertest');
    expect((await request(app.getHttpServer()).get('/v1/nutrition/menu')).status).toBe(401);
    expect(await menu(agent)).toMatchObject({ slots: [], frequent: [] });
  });

  it('monta o dia, aceita uma opção como refeição e fecha o horário', async () => {
    await agent.put('/v1/profile').send({ ...sampleInterview, dietaryRestrictions: 'não como peixe' });
    expect((await agent.post('/v1/plans/training/generate').send({})).status).toBeLessThan(300);
    const before = await menu(agent);
    expect(before.slots).toHaveLength(4);
    expect(JSON.stringify(before.slots)).not.toMatch(/tilapia|atum/);
    const lunch = before.slots[1]!;
    const res = await agent.post('/v1/meals').send({ mealType: lunch.mealType, items: lunch.options[0]!.items });
    expect(res.status).toBe(201);
    const after = await menu(agent);
    expect(after.slots[1]!.status).toBe('done');
    expect(after.frequent[0]).toMatchObject({ mealType: 'lunch', times: 1 });
  });

  it('não mostra refeições de outra pessoa', async () => {
    const other = (await registerUser(app, 'Caio')).agent;
    expect((await menu(other)).frequent).toEqual([]);
  });

  it('texto simples não precisa de IA nem de consentimento; o resto precisa', async () => {
    const ok = await agent.post('/v1/meals/describe').send({ text: '2 ovos e 1 pão francês' });
    expect(ok.status).toBe(200);
    expect(mealAnalysisSchema.parse(ok.body).items.map((i) => i.portionDescription)).toEqual(['2 unidades', '1 unidade']);
    expect((await agent.post('/v1/meals/describe').send({ text: '' })).status).toBe(400);
    expect((await agent.post('/v1/meals/describe').send({ text: 'um pratão da vó' })).status).toBe(403);
    await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted' });
    const off = await agent.post('/v1/meals/describe').send({ text: 'um pratão da vó' });
    expect(mealAnalysisSchema.parse(off.body).status).toBe('unavailable');
  });

  it('o coach comenta só a refeição que fecha o dia', async () => {
    const events = app.get(CoachEventsService);
    const items = [{ name: 'Arroz', energyKcal: 200, proteinGrams: 4, carbohydrateGrams: 40, fatGrams: 1 }];
    const count = async () => {
      await events.drain();
      return ((await agent.get('/v1/coach/messages')).body as Array<{ trigger: string }>).filter((m) => m.trigger === 'meal_logged').length;
    };
    expect(await count()).toBe(0);
    await agent.post('/v1/meals').send({ mealType: 'dinner', items });
    expect(await count()).toBe(1);
    await agent.post('/v1/meals').send({ mealType: 'dinner', items });
    expect(await count()).toBe(1);
  });
});
