import { apiErrorSchema, meSchema } from '@linesfit/contracts';
import { consents, eq, sessions } from '@linesfit/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, registerUser, testDb, uniqueEmail, useTestApp } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });

function sessionCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith('lf_session='));
}

describe('auth', () => {
  it('health é público', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('register cria conta, cookie httpOnly e consentimentos; me responde', async () => {
    const email = uniqueEmail('Reg').toUpperCase();
    const agent = request.agent(ctx.app.getHttpServer());
    const res = await agent.post('/v1/auth/register').send({ email, password: PASSWORD, displayName: 'Bia', acceptedTerms: true });
    expect(res.status).toBe(201);
    const me = meSchema.parse(res.body);
    expect(me.email).toBe(email.toLowerCase());
    expect(me.timezone).toBe('America/Sao_Paulo');
    expect(me.onboardingCompleted).toBe(false);

    const cookie = sessionCookie(res)!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Secure/i); // só em produção
    expect(cookie).toMatch(/Expires=/i);

    // banco guarda só o hash do token
    const token = decodeURIComponent(cookie.split(';')[0]!.split('=')[1]!);
    const rows = await testDb.db.select().from(sessions).where(eq(sessions.userId, me.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.tokenHash).not.toBe(token);
    expect(rows[0]!.tokenHash).toMatch(/^[0-9a-f]{64}$/);

    const purposes = (await testDb.db.select().from(consents).where(eq(consents.userId, me.id))).map((c) => c.purpose).sort();
    expect(purposes).toEqual(['privacy', 'terms']);

    const meRes = await agent.get('/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.id).toBe(me.id);
  });

  it('e-mail duplicado → 409', async () => {
    const { email } = await registerUser(ctx.app, 'Dup');
    const res = await request(ctx.app.getHttpServer()).post('/v1/auth/register')
      .send({ email: email.toUpperCase(), password: PASSWORD, displayName: 'Outra', acceptedTerms: true });
    expect(res.status).toBe(409);
    expect(apiErrorSchema.parse(res.body).message).toMatch(/cadastrado/);
  });

  it('sem cookie → 401 no formato padrão', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/v1/auth/me');
    expect(res.status).toBe(401);
    expect(apiErrorSchema.parse(res.body).statusCode).toBe(401);
  });

  it('cookie inválido → 401', async () => {
    const res = await request(ctx.app.getHttpServer()).get('/v1/profile').set('Cookie', 'lf_session=abc');
    expect(res.status).toBe(401);
  });

  it('login ok, senha errada 401, logout invalida a sessão', async () => {
    const { email } = await registerUser(ctx.app, 'Log');
    const agent = request.agent(ctx.app.getHttpServer());

    const wrong = await agent.post('/v1/auth/login').send({ email, password: 'errada-123' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.message).toBe('E-mail ou senha inválidos.');

    const unknown = await agent.post('/v1/auth/login').send({ email: uniqueEmail('ninguem'), password: 'x' });
    expect(unknown.status).toBe(401);

    const ok = await agent.post('/v1/auth/login').send({ email, password: PASSWORD });
    expect(ok.status).toBe(200);
    meSchema.parse(ok.body);
    const cookie = sessionCookie(ok)!;
    expect(cookie).toBeTruthy();

    expect((await agent.get('/v1/auth/me')).status).toBe(200);

    const out = await agent.post('/v1/auth/logout');
    expect(out.status).toBe(204);
    expect(sessionCookie(out)).toMatch(/lf_session=;/);

    // cookie antigo não vale mais
    const reuse = await request(ctx.app.getHttpServer()).get('/v1/auth/me').set('Cookie', cookie.split(';')[0]!);
    expect(reuse.status).toBe(401);
  });

  it('sessão expirada → 401', async () => {
    const { agent, me } = await registerUser(ctx.app, 'Exp');
    await testDb.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.userId, me.id));
    expect((await agent.get('/v1/auth/me')).status).toBe(401);
  });

  it('rate limit de login por IP+e-mail → 429, mesmo com a senha certa', async () => {
    const { email } = await registerUser(ctx.app, 'Rate');
    const server = ctx.app.getHttpServer();
    for (let i = 0; i < 5; i++) {
      const res = await request(server).post('/v1/auth/login').send({ email, password: 'errada-123' });
      expect(res.status).toBe(401);
    }
    const blocked = await request(server).post('/v1/auth/login').send({ email, password: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(apiErrorSchema.parse(blocked.body).message).toMatch(/Muitas tentativas/);

    // outro e-mail do mesmo IP não é afetado
    const other = await registerUser(ctx.app, 'Free');
    const ok = await request(server).post('/v1/auth/login').send({ email: other.email, password: PASSWORD });
    expect(ok.status).toBe(200);
  });
});
