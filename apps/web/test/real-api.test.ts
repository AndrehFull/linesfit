/**
 * Fluxo completo contra a API real (opcional).
 * LINESFIT_REAL_API=http://localhost:3333 npx vitest run test/real-api.test.ts
 */
import { describe, expect, it } from 'vitest';
import { createHttpApi } from '@/lib/api/client';
import { ApiError } from '@/lib/api/errors';

const BASE = process.env.LINESFIT_REAL_API;

/** fetch com "cookie jar" mínimo (Node não guarda cookies). */
function jarFetch(): typeof fetch {
  let cookie = '';
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('Cookie', cookie);
    headers.set('Origin', 'http://localhost:3000');
    const res = await fetch(input, { ...init, headers });
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const pair = c.split(';')[0]!;
      const [name] = pair.split('=');
      cookie = [...cookie.split('; ').filter((x) => x && !x.startsWith(`${name}=`)), pair].join('; ');
    }
    return res;
  }) as typeof fetch;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!BASE)('API real: fluxo completo', () => {
  it('criar conta → onboarding → hoje → check-in → treino → dieta → coach → evolução → perfil', async () => {
    const api = createHttpApi({ baseUrl: BASE!, fetch: jarFetch() });
    await api.health();
    const email = `web-e2e-${Date.now()}@linesfit.test`;
    const me = await api.register({ email, password: 'senha-forte-123', displayName: 'E2E Web', acceptedTerms: true });
    expect(me.onboardingCompleted).toBe(false);
    await api.consent({ purpose: 'terms', decision: 'granted', documentVersion: '1.0' });

    // antes do onboarding
    expect(await api.activePlan()).toBeNull();
    expect(await api.todayCheckIn()).toBeNull();
    const t0 = await api.today();
    expect(t0.onboardingCompleted).toBe(false);

    await api.putProfile({
      goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 4, sessionMinutes: 60, equipment: 'full_gym',
      sex: 'male', birthYear: 1993, heightCm: 178, weightKg: 78, activityLevel: 'moderate',
      measurements: { waistCm: 84, chestCm: 100, armCm: 35 },
    });
    const plan = await api.generatePlan();
    expect(plan.status).toBe('active');
    expect((await api.me()).onboardingCompleted).toBe(true);
    expect((await api.listPlans()).length).toBeGreaterThanOrEqual(1);
    expect((await api.exercises()).length).toBeGreaterThan(10);

    // hoje + check-in
    const ci = await api.checkIn({ sleepQuality: 2, energy: 3, soreness: 2, stress: 3, painLocations: ['shoulder'], notes: '' });
    expect((await api.todayCheckIn())?.id).toBe(ci.id);
    const today = await api.today();
    expect(today.nextWorkout).not.toBeNull();

    // treino
    const day = today.nextWorkout!.day;
    const w = await api.startWorkout({ dayKey: day.key });
    expect((await api.startWorkout({ dayKey: day.key })).id).toBe(w.id);
    const ex = w.plannedExercises[0]!;
    const s1 = await api.logSet(w.id, { exerciseId: ex.exerciseId, setNumber: 1, loadKg: 40, repetitions: 10, rpe: 8 });
    const s1b = await api.logSet(w.id, { exerciseId: ex.exerciseId, setNumber: 1, loadKg: 42.5, repetitions: 9, rpe: 8 });
    expect(s1b.loadKg).toBe(42.5);
    await api.logSet(w.id, { exerciseId: ex.exerciseId, setNumber: 2, loadKg: 42.5, repetitions: 8, rpe: null });
    const got = await api.getWorkout(w.id);
    expect(got.sets.filter((s) => s.exerciseId === ex.exerciseId)).toHaveLength(2);
    const s2 = got.sets.find((s) => s.setNumber === 2)!;
    await api.deleteSet(w.id, s2.id);
    void s1;
    const done = await api.completeWorkout(w.id, { perceivedEffort: 8, notes: 'teste e2e' });
    expect(done.status).toBe('completed');
    expect((await api.listWorkouts()).length).toBe(1);

    // dieta
    expect(await api.nutritionTargets()).not.toBeNull();
    const foods = await api.foods('arroz');
    expect(foods.length).toBeGreaterThan(0);
    const f = foods[0]!;
    const meal = await api.createMeal({ mealType: 'lunch', source: 'manual', items: [{ name: f.name, foodId: f.id, grams: 150, portionDescription: '150 g', energyKcal: Math.round(f.per100g.energyKcal * 1.5), proteinGrams: f.per100g.proteinGrams * 1.5, carbohydrateGrams: f.per100g.carbohydrateGrams * 1.5, fatGrams: f.per100g.fatGrams * 1.5, confidence: 'high' }] });
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const nd = await api.nutritionDay(date);
    expect(nd.meals.some((m) => m.id === meal.id)).toBe(true);
    const img = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(1997, 7)]).toString('base64'); // assinatura JPEG
    const denied = await api.analyzeMeal({ imageBase64: img, mimeType: 'image/jpeg', hint: '' }).catch((e: unknown) => e);
    expect(denied).toBeInstanceOf(ApiError);
    expect((denied as ApiError).status).toBe(403);
    await api.consent({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
    const an = await api.analyzeMeal({ imageBase64: img, mimeType: 'image/jpeg', hint: '' });
    expect(['complete', 'unavailable', 'low_quality']).toContain(an.status);
    await api.deleteMeal(meal.id);

    // coach (respostas em segundo plano)
    await sleep(1500);
    const sent = await api.sendCoach('Senti dor no ombro no supino');
    expect(sent.messages.length).toBeGreaterThanOrEqual(2);
    const msgs = await api.coachMessages({ limit: 50 });
    expect(msgs.length).toBeGreaterThanOrEqual(2);
    const sorted = [...msgs].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    expect(msgs.map((m) => m.id)).toEqual(sorted.map((m) => m.id));
    await api.markRead(msgs.filter((m) => !m.readAt).map((m) => m.id));
    await api.markRead();
    expect((await api.today()).unreadCoachMessages).toBe(0);
    const props = await api.proposals();
    const pending = props.filter((p) => p.status === 'pending');
    if (pending[0]) {
      const r = await api.rejectProposal(pending[0].id);
      expect(r.proposal.status).toBe('rejected');
    }
    await api.weeklyReview();
    const notes = await api.notes();
    if (notes[0]) await api.deleteNote(notes[0].id);

    // evolução
    await api.addProgress({ weightKg: 78.4, measurements: { waistCm: 83.5 }, notes: '' });
    expect((await api.listProgress()).length).toBeGreaterThanOrEqual(1);
    const body = await api.body();
    expect(body.muscles).toHaveLength(11);
    expect(body.lines).toHaveLength(4);
    expect((await api.status()).length).toBe(4);

    // perfil
    const upd = await api.updateMe({ timezone: 'America/Recife', displayName: 'E2E Web 2' });
    expect(upd.timezone).toBe('America/Recife');
    expect((await api.getProfile()).interview?.goal).toBe('hypertrophy');
    const bundle = await api.export();
    expect(bundle.me.email).toBe(email);
    await api.logout();
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    await api.login({ email, password: 'senha-forte-123' });
    await api.deleteAccount();
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
  }, 60_000);
});
