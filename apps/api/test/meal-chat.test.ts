import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { nutritionDaySchema, todaySchema } from '@linesfit/contracts';
import { createMockLlm } from '@linesfit/engine';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { localInstant } from '../src/common/time.js';
import { registerUser, resetDatabase, sampleInterview, startApp, type Agent } from './helpers.js';

let app: NestExpressApplication;
let agent: Agent;
let other: Agent;
beforeAll(async () => {
  await resetDatabase();
  app = await startApp();
  agent = (await registerUser(app, 'Come')).agent;
  other = (await registerUser(app, 'Outra')).agent;
  for (const a of [agent, other]) await a.put('/v1/profile').send({ ...sampleInterview, equipment: 'full_gym', hasMedicalClearance: true });
});
afterEach(() => app.get(LlmRegistry).override({ coach: null }));
afterAll(async () => { await app.close(); });
const today = async () => todaySchema.parse((await agent.get('/v1/today')).body).date;
const day = async (date: string, a = agent) => nutritionDaySchema.parse((await a.get(`/v1/nutrition/day?date=${date}`)).body);
const say = async (text: string, a = agent) => { const r = await a.post('/v1/coach/messages').send({ text }); expect(r.status).toBeLessThan(300); return r.body.messages.at(-1).content as string; };
const before = (date: string, n: number) => new Date(Date.parse(date) - n * 86_400_000).toISOString().slice(0, 10);

it('hora local vira o instante certo', () => {
  expect(localInstant('America/Sao_Paulo', '2026-12-31', '08:00').toISOString()).toBe('2026-12-31T11:00:00.000Z');
  expect(localInstant('America/New_York', '2026-07-01', '20:00').toISOString()).toBe('2026-07-02T00:00:00.000Z');
});

it('sem IA: entra no dia certo e não duplica', async () => {
  const date = await today();
  expect(await say('no café da manhã comi 2 ovos e 1 pão francês')).toContain('Registrei');
  const d = await day(date);
  expect(d.meals).toHaveLength(1);
  expect(d.meals[0]).toMatchObject({ mealType: 'breakfast' });
  expect(d.totals.energyKcal).toBeGreaterThan(200);
  expect(await say('no café da manhã comi 2 ovos e 1 pão francês')).toContain('já estava registrada');
  expect((await day(date)).meals).toHaveLength(1);
  await say('ontem almocei 2 ovos');
  expect((await day(before(date, 1))).meals[0]).toMatchObject({ mealType: 'lunch' });
  expect((await day(date)).meals).toHaveLength(1);
});

it('com IA: corrige a refeição do próprio usuário; de outra conta, não', async () => {
  const date = await today();
  const [meal] = (await day(date)).meals;
  const args = { mealType: 'breakfast', replacesMealId: meal!.id, items: [{ name: 'ovo cozido', grams: 150, portionDescription: '3 unidades', energyKcal: 220, proteinGrams: 19, carbohydrateGrams: 1, fatGrams: 14, quantityStated: true }] };
  const script = () => createMockLlm([{ toolCalls: [{ id: 'x', name: 'log_meal', arguments: JSON.stringify(args) }] }, { content: 'Feito.' }] as never);
  app.get(LlmRegistry).override({ coach: script() });
  await say('foram 3 ovos', other);
  expect((await day(date, other)).meals).toHaveLength(0);
  expect((await day(date)).meals[0]!.id).toBe(meal!.id);
  app.get(LlmRegistry).override({ coach: script() });
  await say('foram 3 ovos e sem pão');
  const after = await day(date);
  expect(after.meals).toHaveLength(1);
  expect(after.meals[0]!.items).toHaveLength(1);
  expect(after.meals[0]!.items[0]!.grams).toBe(150);
});

it('foto no chat: pede consentimento, registra como foto e não guarda a imagem', async () => {
  const imageBase64 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(600_000, 7)]).toString('base64');
  const body = { text: 'meu lanche', images: [{ imageBase64, mimeType: 'image/jpeg' }] };
  const post = (b: object) => agent.post('/v1/coach/messages').send(b);
  expect((await post(body)).status).toBe(403);
  await agent.post('/v1/consents').send({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
  expect((await post({ text: '', images: [] })).status).toBe(400);
  expect((await post({ images: [{ imageBase64: Buffer.alloc(200, 1).toString('base64'), mimeType: 'image/jpeg' }] })).status).toBe(400);
  const args = { mealType: 'snack', items: [{ name: 'banana prata', grams: 80, energyKcal: 78, proteinGrams: 1, carbohydrateGrams: 20, fatGrams: 0, quantityStated: false }] };
  const mock = createMockLlm([{ toolCalls: [{ id: 'x', name: 'log_meal', arguments: JSON.stringify(args) }] }, { content: 'Lanche registrado.' }] as never);
  app.get(LlmRegistry).override({ coach: mock });
  expect((await post(body)).status).toBeLessThan(300);
  expect((await day(await today())).meals.find((m) => m.mealType === 'snack')).toMatchObject({ source: 'photo' });
  expect(JSON.stringify(mock.calls[0]!.messages)).toContain('mealsToday');
  const history = JSON.stringify((await agent.get('/v1/coach/messages')).body);
  expect(history).toContain('[1 foto] meu lanche');
  expect(history).not.toContain(imageBase64.slice(0, 60));
});
