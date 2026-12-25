import { describe, expect, it, vi } from 'vitest';
import { API_ROUTES } from '@linesfit/contracts';
import { buildPath, createHttpApi, parseRoute } from '@/lib/api/client';
import { ApiError, friendlyError } from '@/lib/api/errors';
import { createMockApi } from '@/lib/api/mock';

const me = { id: '3f2504e0-4f89-41d3-9a0c-0305e82c3301', email: 'a@b.com', displayName: 'Ana', timezone: 'America/Sao_Paulo', onboardingCompleted: true, createdAt: '2026-12-01T10:00:00.000Z' };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function setup(response: Response | (() => Promise<Response>)) {
  const fetchMock = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => (typeof response === 'function' ? response() : response));
  const api = createHttpApi({ baseUrl: 'http://api.test/', fetch: fetchMock as unknown as typeof fetch });
  return { api, fetchMock };
}

describe('rotas', () => {
  it('separa método e caminho e monta URLs com parâmetros e query', () => {
    expect(parseRoute('nutritionDay')).toEqual({ method: 'GET', path: '/v1/nutrition/day' });
    expect(buildPath('logSet', { id: 'w 1' })).toBe('/v1/workouts/w%201/sets');
    expect(buildPath('deleteSet', { id: 'w1', setId: 's2' })).toBe('/v1/workouts/w1/sets/s2');
    expect(buildPath('foods', {}, { q: 'arroz' })).toBe('/v1/foods?q=arroz');
    expect(buildPath('coachMessages', {}, { limit: 20, before: undefined })).toBe('/v1/coach/messages?limit=20');
  });
  it('a interface cobre todas as rotas do contrato', () => {
    const api = createHttpApi({ fetch: vi.fn() as unknown as typeof fetch });
    for (const route of Object.keys(API_ROUTES)) expect(typeof (api as unknown as Record<string, unknown>)[route]).toBe('function');
    const mock = createMockApi({ latencyMs: 0, storage: null });
    for (const route of Object.keys(API_ROUTES)) expect(typeof (mock as unknown as Record<string, unknown>)[route]).toBe('function');
  });
});

describe('client HTTP', () => {
  it('envia cookies, faz parse com zod e usa a base configurada', async () => {
    const { api, fetchMock } = setup(json(me));
    const r = await api.me();
    expect(r.email).toBe('a@b.com');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/auth/me');
    expect(init?.credentials).toBe('include');
    expect(init?.method).toBe('GET');
  });

  it('serializa corpo validado (com defaults do schema)', async () => {
    const { api, fetchMock } = setup(json({ id: '3f2504e0-4f89-41d3-9a0c-0305e82c3302', exerciseId: 'bench_press', exerciseName: 'Supino', position: 0, setNumber: 1, loadKg: 60, repetitions: 10, rpe: null, completedAt: '2026-12-25T10:00:00.000Z' }));
    await api.logSet('w1', { exerciseId: 'bench_press', setNumber: 1, loadKg: 60, repetitions: 10, rpe: null });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('http://api.test/v1/workouts/w1/sets');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ exerciseId: 'bench_press', setNumber: 1, loadKg: 60, repetitions: 10, rpe: null });
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('aceita 204 sem corpo em rotas void', async () => {
    const { api } = setup(new Response(null, { status: 204 }));
    await expect(api.logout()).resolves.toBeUndefined();
  });

  it('retorna null em 404 para recursos opcionais', async () => {
    const { api } = setup(json({ statusCode: 404, error: 'Not Found', message: 'sem plano' }, 404));
    await expect(api.activePlan()).resolves.toBeNull();
  });

  it('converte corpo de erro em ApiError tipado', async () => {
    const { api } = setup(json({ statusCode: 401, error: 'Unauthorized', message: 'Sessão expirada' }, 401));
    const err = await api.me().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).isUnauthorized).toBe(true);
    expect((err as ApiError).message).toBe('Sessão expirada');
    expect(friendlyError(err)).toMatch(/sessão expirou/i);
  });

  it('erro HTTP sem corpo padrão também vira ApiError', async () => {
    const { api } = setup(new Response('<html>bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }));
    const err = (await api.today().catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(502);
    expect(err.code).toBe('http_error');
    expect(friendlyError(err)).toMatch(/servidor/);
  });

  it('rejeita resposta fora do schema com invalid_response', async () => {
    const { api } = setup(json({ id: 'x' }));
    const err = (await api.me().catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('invalid_response');
  });

  it('falha de rede vira network_error', async () => {
    const { api } = setup(() => Promise.reject(new TypeError('Failed to fetch')));
    const err = (await api.health().catch((e: unknown) => e)) as ApiError;
    expect(err.code).toBe('network_error');
    expect(err.status).toBe(0);
    expect(friendlyError(err)).toMatch(/conexão/);
  });
});
