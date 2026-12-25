import { apiErrorSchema } from '@linesfit/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerUser, uniqueEmail, useTestApp, type Agent } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
let agent: Agent;

beforeAll(async () => {
  ({ agent } = await registerUser(ctx.app, 'Val'));
});

describe('validação e erros padronizados', () => {
  it('register sem aceitar termos → 400 com detalhes', async () => {
    const res = await request(ctx.app.getHttpServer()).post('/v1/auth/register')
      .send({ email: uniqueEmail(), password: 'curta', displayName: '', acceptedTerms: false });
    expect(res.status).toBe(400);
    const body = apiErrorSchema.parse(res.body);
    expect(body.error).toBe('Bad Request');
    expect(body.message).toMatch(/Dados inválidos/);
    const paths = (body.details as Array<{ path: string }>).map((d) => d.path).sort();
    expect(paths).toEqual(['acceptedTerms', 'displayName', 'password']);
    // não ecoa a senha
    expect(JSON.stringify(res.body)).not.toContain('curta');
  });

  it('JSON malformado → 400', async () => {
    const res = await request(ctx.app.getHttpServer()).post('/v1/auth/login')
      .set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(apiErrorSchema.parse(res.body).message).toMatch(/JSON inválido/);
  });

  it('corpo acima do limite → 413', async () => {
    const res = await agent.post('/v1/meals').set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(11 * 1024 * 1024) }));
    expect(res.status).toBe(413);
    expect(apiErrorSchema.parse(res.body).message).toMatch(/grande demais/);
  });

  it('corpo de ~8 MB (foto base64) passa pelo parser', async () => {
    const res = await agent.post('/v1/meals').send({ mealType: 'lunch', items: [], blob: 'x'.repeat(8 * 1024 * 1024) });
    expect(res.status).toBe(400); // inválido pelo schema, mas não 413
  });

  it('profile inválido → 400', async () => {
    const res = await agent.put('/v1/profile').send({ goal: 'fly', daysPerWeek: 9 });
    expect(res.status).toBe(400);
    apiErrorSchema.parse(res.body);
  });

  it('query inválida → 400', async () => {
    expect((await agent.get('/v1/nutrition/day?date=31-12-2026')).status).toBe(400);
    expect((await agent.get('/v1/coach/messages?limit=0')).status).toBe(400);
    expect((await agent.get('/v1/coach/proposals?status=foo')).status).toBe(400);
  });

  it('id de rota inválido → 400', async () => {
    const res = await agent.get('/v1/workouts/not-a-uuid');
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Identificador inválido.');
  });

  it('refeição sem itens → 400; check-in fora da faixa → 400', async () => {
    expect((await agent.post('/v1/meals').send({ mealType: 'lunch', items: [] })).status).toBe(400);
    expect((await agent.post('/v1/checkins').send({ sleepQuality: 9, energy: 3, soreness: 2 })).status).toBe(400);
  });

  it('rota inexistente → 404 padronizado', async () => {
    const res = await agent.get('/v1/nada');
    expect(res.status).toBe(404);
    expect(apiErrorSchema.parse(res.body).message).toBe('Rota não encontrada.');
  });

  it('endpoints da onda 2 → 501', async () => {
    for (const [method, path] of [
      ['post', '/v1/plans/training/generate'], ['get', '/v1/today'], ['post', '/v1/coach/messages'],
      ['post', '/v1/coach/weekly-review'], ['get', '/v1/foods'], ['post', '/v1/meals/analyze'], ['get', '/v1/insights/status'],
    ] as const) {
      const res = await agent[method](path).send({});
      expect(res.status, path).toBe(501);
      apiErrorSchema.parse(res.body);
    }
  });

  it('CORS com credenciais para WEB_ORIGIN', async () => {
    const res = await request(ctx.app.getHttpServer()).options('/v1/auth/me')
      .set('Origin', 'http://localhost:3000').set('Access-Control-Request-Method', 'GET');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(ctx.app.getHttpServer()).options('/v1/auth/me')
      .set('Origin', 'http://evil.test').set('Access-Control-Request-Method', 'GET');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
  });
});
