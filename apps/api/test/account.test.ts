import { exportSchema } from '@linesfit/contracts';
import { coachNotes, eq, sessions, tenants, users, workouts } from '@linesfit/database';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { insertActivePlan, PASSWORD, registerUser, sampleInterview, testDb, userRow, useTestApp } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });

describe('conta: export e exclusão', () => {
  it('export devolve bundle completo e válido', async () => {
    const { agent, me } = await registerUser(ctx.app, 'Export');
    await agent.put('/v1/profile').send(sampleInterview);
    await insertActivePlan(me.id);
    const w = await agent.post('/v1/workouts').send({ dayKey: 'A' });
    await agent.post(`/v1/workouts/${w.body.id}/sets`).send({ exerciseId: 'bench_press', setNumber: 1, loadKg: 30, repetitions: 10 });
    await agent.post(`/v1/workouts/${w.body.id}/complete`).send({ perceivedEffort: 7 });
    await agent.post('/v1/meals').send({ mealType: 'breakfast', items: [{ name: 'Pão', energyKcal: 150, proteinGrams: 5, carbohydrateGrams: 28, fatGrams: 2 }] });
    await agent.post('/v1/checkins').send({ sleepQuality: 4, energy: 4, soreness: 2 });
    await agent.post('/v1/progress').send({ weightKg: 64.2 });
    const u = await userRow(me.id);
    await testDb.db.insert(coachNotes).values({ tenantId: u.tenantId, userId: u.id, category: 'preference', content: 'Prefere treinar cedo' });

    const res = await agent.get('/v1/account/export');
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment/);
    const bundle = exportSchema.parse(res.body);
    expect(bundle.me.id).toBe(me.id);
    expect(bundle.profile.version).toBe(1);
    expect(bundle.plans).toHaveLength(1);
    expect(bundle.workouts).toHaveLength(1);
    expect(bundle.workouts[0]!.sets).toHaveLength(1);
    expect(bundle.meals).toHaveLength(1);
    expect(bundle.checkIns).toHaveLength(1);
    expect(bundle.progress).toHaveLength(1);
    expect(bundle.coachNotes).toHaveLength(1);
    expect(JSON.stringify(bundle)).not.toContain('scrypt'); // nunca exporta hash de senha
  });

  it('DELETE /account apaga o tenant em cascata e limpa o cookie', async () => {
    const { agent, me, email } = await registerUser(ctx.app, 'Bye');
    const other = await registerUser(ctx.app, 'Stay');
    await agent.put('/v1/profile').send(sampleInterview);
    await insertActivePlan(me.id);
    await agent.post('/v1/workouts').send({ dayKey: 'A' });
    const { tenantId } = await userRow(me.id);

    const res = await agent.delete('/v1/account');
    expect(res.status).toBe(204);
    const cookies = res.headers['set-cookie'] as unknown as string[];
    expect(cookies.find((c) => c.startsWith('lf_session='))).toMatch(/lf_session=;/);

    expect((await agent.get('/v1/auth/me')).status).toBe(401);
    expect(await testDb.db.select().from(tenants).where(eq(tenants.id, tenantId))).toHaveLength(0);
    expect(await testDb.db.select().from(users).where(eq(users.id, me.id))).toHaveLength(0);
    expect(await testDb.db.select().from(sessions).where(eq(sessions.userId, me.id))).toHaveLength(0);
    expect(await testDb.db.select().from(workouts).where(eq(workouts.tenantId, tenantId))).toHaveLength(0);

    const login = await request(ctx.app.getHttpServer()).post('/v1/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(401);

    // outro usuário não é afetado
    expect((await other.agent.get('/v1/auth/me')).status).toBe(200);
  });
});
