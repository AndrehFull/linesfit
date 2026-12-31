import { existsSync, mkdtempSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createMockLlm } from '@linesfit/engine';
import { bodyScans, storedObjects } from '@linesfit/database';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LlmRegistry } from '../src/ai/llm.registry.js';
import { cleanJpeg } from '../src/common/jpeg.js';
import { AppConfig } from '../src/config/app-config.js';
import { ObjectStorage } from '../src/storage/object-storage.js';
import { PhotosService } from '../src/storage/photos.service.js';
import { insertActivePlan, registerUser, resetDatabase, sampleInterview, samplePlanContent, startApp, testDb, type Agent } from './helpers.js';

const dir = mkdtempSync(path.join(tmpdir(), 'linesfit-photos-'));
/** JPEG mínimo com EXIF "GPS-SECRETO" */
function jpeg(width = 720, height = 1280): Buffer {
  const seg = (m: number, body: Buffer) => { const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(body.length + 2, 2); return Buffer.concat([h, body]); };
  const sof = Buffer.from([8, 0, 0, 0, 0, 1, 1, 0x11, 0]); sof.writeUInt16BE(height, 1); sof.writeUInt16BE(width, 3);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe1, Buffer.from('Exif\0\0GPS-SECRETO')), seg(0xfe, Buffer.from('comentario')), seg(0xc0, sof), seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.alloc(200, 7), Buffer.from([0xff, 0xd9]), Buffer.from('RABO')]);
}
const b64 = jpeg().toString('base64');
const answer = (over = {}) => JSON.stringify({
  usable: true, front: { headTop: 100, feet: 900, waist: [370, 630], hip: [350, 640], thigh: [360, 500] }, side: null, bodyFat: { low: 24, high: 30 },
  fatAreas: ['hips', 'invalida'], strong: ['back'], lagging: ['chest'], posture: ['Ombros um pouco à frente.'], confidence: 'moderate', ...over,
});
const files = (d = dir): string[] => (existsSync(d) ? readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => f.name) : []);

let app: NestExpressApplication;
const llm = (...texts: string[]) => { const mock = createMockLlm(texts.flatMap((t) => [{ content: t }, { content: t }, { content: t }]) as never); app.get(LlmRegistry).override({ body: mock }); return mock; };
const consent = (a: Agent, purpose: string, decision = 'granted') => a.post('/v1/consents').send({ purpose, decision }).expect(201);
const send = (a: Agent, body: object = {}) => a.post('/v1/body/scans').send({ photos: [{ view: 'front', imageBase64: b64 }], ...body });
async function person(name = 'Ana', over = {}) {
  const u = await registerUser(app, name);
  await u.agent.put('/v1/profile').send({ ...sampleInterview, ...over }).expect(200);
  return u;
}

beforeAll(async () => { process.env.PHOTO_DIR = dir; app = await startApp(); });
afterAll(async () => { await app.close(); delete process.env.PHOTO_DIR; });
beforeEach(async () => { await resetDatabase(); });

describe('avaliação corporal', () => {
  it('limpa metadados e o que vem depois da imagem', () => {
    const out = cleanJpeg(jpeg())!;
    expect(out).toMatchObject({ width: 720, height: 1280 });
    expect(out.data.toString('latin1')).not.toMatch(/GPS|comentario|RABO/);
    expect(cleanJpeg(Buffer.from('nada'))).toBeNull();
    expect(cleanJpeg(jpeg().subarray(0, 60))).toBeNull();
  });

  it('sem autorização não analisa nem guarda', async () => {
    const { agent } = await person();
    const mock = llm(answer());
    await send(agent).expect(403);
    expect((mock as unknown as { calls?: unknown[] }).calls ?? []).toHaveLength(0);
    expect(await testDb.db.select().from(bodyScans)).toHaveLength(0);
  });

  it('só análise: devolve o resultado e não guarda foto nenhuma', async () => {
    const { agent } = await person();
    await consent(agent, 'ai_analysis');
    llm(answer());
    const before = files().length;
    const { body } = await send(agent).expect(201);
    expect(body).toMatchObject({ status: 'complete', photos: [], fatAreas: ['hips'], lagging: ['chest'] });
    expect(body.estimated.waistCm).toBeGreaterThan(50);
    expect(files()).toHaveLength(before);
    expect(await testDb.db.select().from(storedObjects)).toHaveLength(0);
  });

  it('com as duas: guarda, só o dono vê, boneco usa as medidas e o plano ganha proposta', async () => {
    const { agent, me } = await person();
    await insertActivePlan(me.id, { ...samplePlanContent, days: samplePlanContent.days.map((d) => ({ ...d, exercises: d.exercises.map((e) => (e.exerciseId === 'bench_press' ? { ...e, exerciseId: 'barbell-bench-press' } : e)) })) });
    await consent(agent, 'ai_analysis'); await consent(agent, 'photo_storage');
    llm(answer());
    const { body } = await send(agent, { tape: { waistCm: 74, neckCm: 32, hipCm: 99 } }).expect(201);
    expect(body.photos).toHaveLength(1);
    expect(body.bodyFat.source).toBe('tape_photo');
    expect(body.proposals).toBeGreaterThan(0);
    const url = `/v1/body/photos/${body.photos[0].id}`;
    const photo = await agent.get(url).expect(200);
    expect(photo.headers['cache-control']).toContain('no-store');
    expect(Buffer.from(photo.body).toString('latin1')).not.toContain('GPS');
    const other = await person('Bia');
    await other.agent.get(url).expect(404);
    await other.agent.delete(`/v1/body/scans/${body.id}`).expect(404);
    await (await import('supertest')).default(app.getHttpServer()).get(url).expect(401);

    const insights = (await agent.get('/v1/insights/body').expect(200)).body;
    expect(insights.current.measurements.waistCm).toBe(74);
    expect(insights.current.estimatedKeys).toContain('thighCm');
    expect(insights.current.estimatedKeys).not.toContain('waistCm');
    expect(insights.current.bodyFatPct).toBeGreaterThan(15);
    const timeline = (await agent.get('/v1/insights/timeline').expect(200)).body;
    expect(timeline).toHaveLength(1);
    expect(timeline[0]).toMatchObject({ tape: { waistCm: 74 }, scans: [{ id: body.id, photos: [{ id: body.photos[0].id }] }] });
    expect((await other.agent.get('/v1/insights/timeline').expect(200)).body[0].scans).toEqual([]);
    const progress = (await agent.get('/v1/progress').expect(200)).body;
    expect(progress[0].measurements).toEqual({ waistCm: 74, neckCm: 32, hipCm: 99 }); // só fita
    expect((await agent.get('/v1/account/export').expect(200)).body.bodyScans).toHaveLength(1);
  });

  it('apagar avaliação, retirar a permissão e excluir a conta apagam os arquivos', async () => {
    const { agent } = await person();
    await consent(agent, 'ai_analysis'); await consent(agent, 'photo_storage');
    const start = files().length;
    llm(answer(), answer(), answer());
    const a = (await send(agent).expect(201)).body;
    await send(agent).expect(201);
    expect(files()).toHaveLength(start + 2);
    await agent.delete(`/v1/body/scans/${a.id}`).expect(204);
    expect(files()).toHaveLength(start + 1);
    await consent(agent, 'photo_storage', 'revoked');
    expect(files()).toHaveLength(start);
    const left = (await agent.get('/v1/body/scans').expect(200)).body;
    expect(left).toHaveLength(1); expect(left[0].photos).toEqual([]);
    await consent(agent, 'photo_storage');
    await send(agent).expect(201);
    expect(files()).toHaveLength(start + 1);
    await agent.delete('/v1/account').expect(204);
    expect(files()).toHaveLength(start);
  });

  it('menor de idade, foto ruim, IA fora do ar e arquivo inválido', async () => {
    const teen = await person('Teo', { birthYear: new Date().getFullYear() - 17 });
    await consent(teen.agent, 'ai_analysis');
    await send(teen.agent).expect(403);
    const { agent } = await person();
    await consent(agent, 'ai_analysis');
    llm(answer({ usable: false, issue: 'Corpo cortado.' }));
    expect((await send(agent).expect(422)).body.message).toBe('Corpo cortado.');
    let calls = 0;
    app.get(LlmRegistry).override({ body: { provider: 'kie', model: 'x', chat: async () => { calls++; throw new Error('kie.ai HTTP 400: an image in the request could not be used'); } } as never });
    expect((await send(agent).expect(422)).body.message).toMatch(/não aceitou/);
    expect(calls).toBe(3); // as três leituras, sem nova tentativa
    app.get(LlmRegistry).override({ body: null });
    await send(agent).expect(503);
    await consent(agent, 'photo_storage');
    expect((await send(agent).expect(201)).body).toMatchObject({ status: 'photos_only', photos: [{ view: 'front' }] });
    await send(agent, { photos: [{ view: 'front', imageBase64: Buffer.alloc(300, 1).toString('base64') }] }).expect(400);
    await send(agent, { photos: [{ view: 'back', imageBase64: b64 }] }).expect(400);
  });
});

describe('armazenamento S3/R2', () => {
  const store = new Map<string, Buffer>();
  const signed: boolean[] = [];
  let server: Server;
  beforeAll(async () => {
    server = createServer((req, res) => {
      signed.push(/^AWS4-HMAC-SHA256 Credential=chave\//.test(req.headers.authorization ?? ''));
      const url = new URL(req.url!, 'http://x');
      const key = url.pathname.replace('/balde/', '');
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c)).on('end', () => {
        if (req.method === 'PUT') { store.set(key, Buffer.concat(chunks)); res.end(); }
        else if (req.method === 'DELETE') { store.delete(key); res.writeHead(204).end(); }
        else if (url.searchParams.has('list-type')) res.end([...store.keys()].filter((k) => k.startsWith(url.searchParams.get('prefix')!)).map((k) => `<Key>${k}</Key>`).join(''));
        else if (store.has(key)) res.end(store.get(key)); else res.writeHead(404).end();
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  });
  afterAll(() => { server.close(); });

  it('fotos do disco migram para o balde e continuam abrindo', async () => {
    const { agent, me } = await person();
    await consent(agent, 'photo_storage');
    app.get(LlmRegistry).override({ body: null });
    const scan = (await send(agent).expect(201)).body;
    const base = app.get(AppConfig);
    const config = Object.assign(Object.create(Object.getPrototypeOf(base)), base, { s3: { endpoint: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, bucket: 'balde', accessKeyId: 'chave', secretAccessKey: 'segredo', region: 'auto' } }) as AppConfig;
    const storage = new ObjectStorage(config);
    const photos = new PhotosService(testDb.db, storage);
    const before = files().length;
    await photos.moveToRemote();
    expect(files().length).toBe(before - 1);
    expect(store.size).toBe(1);
    const user = { userId: me.id, tenantId: (await testDb.db.select().from(storedObjects))[0]!.tenantId } as never;
    expect((await photos.read(user, scan.photos[0].id)).length).toBeGreaterThan(200);
    await storage.put('s3', 'backups/daily-1.dump', Buffer.from('x'), 'application/octet-stream');
    expect(await storage.listRemote('backups/')).toEqual(['backups/daily-1.dump']);
    await photos.deleteAll(user);
    expect([...store.keys()]).toEqual(['backups/daily-1.dump']);
    expect(signed.every(Boolean)).toBe(true);
  });
});
