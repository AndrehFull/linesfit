import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { aiStatusSchema, nutritionWeekSchema, updateStatusSchema } from '@linesfit/contracts';
import { AppConfig } from '../src/config/app-config.js';
import { aiIssueOf } from '../src/coach/coach.service.js';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { BackupService } from '../src/system/backup.service.js';
import { isNewer } from '../src/system/update.service.js';
import { PASSWORD, registerUser, resetDatabase, sampleInterview, startApp, uniqueEmail, type Agent } from './helpers.js';

let app: NestExpressApplication;
let owner: Agent;
let other: Agent;
let dir: string;
const set = (values: Partial<Record<keyof AppConfig, unknown>>) => Object.assign(app.get(AppConfig), values);

beforeAll(async () => {
  await resetDatabase();
  app = await startApp();
  owner = (await registerUser(app, 'Dona')).agent;
  other = (await registerUser(app, 'Outra')).agent;
  dir = await mkdtemp(path.join(tmpdir(), 'linesfit-'));
  set({ version: '1.0.0', updateDir: dir, backupDir: dir });
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => { await app.close(); await rm(dir, { recursive: true, force: true }); });

describe('cadastro fechado', () => {
  it('first recusa a segunda conta e avisa a tela de login', async () => {
    set({ registration: 'first' });
    const res = await request(app.getHttpServer()).post('/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD, displayName: 'X', acceptedTerms: true });
    expect(res.status).toBe(403);
    expect((await request(app.getHttpServer()).get('/v1/health')).body.registrationOpen).toBe(false);
    set({ registration: 'open' });
  });
  it('produção fecha por padrão', () => {
    expect(new AppConfig({ DATABASE_URL: 'x', NODE_ENV: 'production' }).registration).toBe('first');
  });
});

describe('atualização', () => {
  const github = (version: string) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ tag_name: `v${version}`, body: 'novidades' })));

  it('compara versões', () => {
    expect(isNewer('1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('2.0.0', 'dev')).toBe(false);
  });

  it('só o dono vê e pede; copia o banco antes; sem atualizador ou sem cópia não faz nada', async () => {
    github('1.1.0');
    expect((await request(app.getHttpServer()).get('/v1/system/update')).status).toBe(401);
    expect(updateStatusSchema.parse((await other.get('/v1/system/update')).body)).toMatchObject({ available: false, latest: null });
    expect((await other.post('/v1/system/update').send({})).status).toBe(403);

    expect(updateStatusSchema.parse((await owner.get('/v1/system/update')).body)).toMatchObject({ current: '1.0.0', latest: '1.1.0', available: true, canUpdate: false });
    expect((await owner.post('/v1/system/update').send({})).status).toBe(503);

    await writeFile(path.join(dir, 'heartbeat'), '');
    const create = vi.spyOn(app.get(BackupService), 'create').mockRejectedValueOnce(new Error('disco cheio'));
    expect((await owner.post('/v1/system/update').send({})).status).toBe(503);
    expect(await readdir(dir)).not.toContain('request');

    create.mockResolvedValue('update-x.dump');
    const ok = await owner.post('/v1/system/update').send({});
    expect(ok.status).toBe(202);
    expect(ok.body.phase).toBe('requested');
    expect(await readFile(path.join(dir, 'request'), 'utf8')).toBe('1.1.0');
    // clique repetido não gera outra cópia
    const calls = create.mock.calls.length;
    await owner.post('/v1/system/update').send({});
    expect(create.mock.calls.length).toBe(calls);
  });

  it('mostra o resultado do atualizador e não fica presa', async () => {
    const write = (phase: string, at: Date) => writeFile(path.join(dir, 'status.json'), JSON.stringify({ phase, at: at.toISOString() }));
    await write('rolled_back', new Date(Date.now() + 2000));
    expect((await owner.get('/v1/system/update')).body.phase).toBe('rolled_back');
    set({ version: '1.1.0' });
    expect((await owner.get('/v1/system/update')).body.available).toBe(false);
    const old = new Date(Date.now() - 120_000);
    await utimes(path.join(dir, 'heartbeat'), old, old);
    expect((await owner.get('/v1/system/update')).body.canUpdate).toBe(false);
  });
});

it('plano alimentar traz 7 dias', async () => {
  await owner.put('/v1/profile').send(sampleInterview);
  await owner.post('/v1/plans/training/generate').send({});
  const week = nutritionWeekSchema.parse((await owner.get('/v1/nutrition/week')).body);
  expect(week.days).toHaveLength(7);
  expect(new Set(week.days.map((d) => d.date)).size).toBe(7);
  expect(week.days.every((d) => d.slots.every((s) => s.options.length > 0))).toBe(true);
});

describe('crédito da IA', () => {
  const get = async (a: Agent, refresh = true) => aiStatusSchema.parse((await a.get(`/v1/system/ai${refresh ? '?refresh=1' : ''}`)).body);
  const balance = (data: unknown, status = 200) => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify({ code: status, data }), { status }));
  const later = (ms: number) => { const t = Date.now() + ms; vi.spyOn(Date, 'now').mockImplementation(() => t); };

  it('sem chave: desligada; com chave: saldo só para o dono', async () => {
    const before = app.get(AppConfig).ai;
    expect(await get(owner)).toMatchObject({ state: 'off', credits: null });
    set({ ai: { ...before, provider: 'kie', apiKey: 'segredo-teste' } });
    const f = balance(858);
    expect(await get(owner)).toEqual({ provider: 'kie', state: 'ok', credits: 858, usd: 4.29 });
    expect(await get(other)).toMatchObject({ state: 'ok', credits: null, usd: null });
    await get(owner, false);
    expect(f).toHaveBeenCalledTimes(1); // guardado por um minuto
    for (const [data, status, state] of [[40, 200, 'low'], [-2.11, 200, 'empty'], [null, 500, 'unknown']] as const) {
      vi.restoreAllMocks();
      balance(data, status);
      later(({ low: 10, empty: 20, unknown: 30 })[state] * 60_000);
      expect((await get(owner)).state).toBe(state);
    }
    set({ ai: before });
  });

  it('chat diz por que a IA não respondeu', async () => {
    expect(aiIssueOf('LLM falhou: kie.ai HTTP 402: Credits insufficient')).toBe('no_credits');
    expect(aiIssueOf('LLM falhou: kie.ai: tempo esgotado após 60000 ms')).toBe('unavailable');
    expect(aiIssueOf(undefined)).toBeNull();
    await owner.put('/v1/profile').send(sampleInterview);
    app.get(LlmRegistry).override({ coach: { provider: 'kie', model: 'x', chat: async () => { throw new Error('kie.ai HTTP 402: Credits insufficient'); } } });
    const res = await owner.post('/v1/coach/messages').send({ text: 'oi' });
    expect(res.body).toMatchObject({ mode: 'offline', aiIssue: 'no_credits' });
    app.get(LlmRegistry).override({ coach: null });
    expect((await owner.post('/v1/coach/messages').send({ text: 'oi' })).body.aiIssue).toBeNull();
  });
});
