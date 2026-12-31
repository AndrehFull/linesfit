import { beforeEach, describe, expect, it } from 'vitest';
import {
  bodyInsightsSchema, checkInSchema, coachMessageSchema, coachNoteSchema, coachProposalSchema, decideProposalResponseSchema,
  exerciseSchema, exportSchema, foodSchema, healthResponseSchema, mealAnalysisSchema, mealSchema, meSchema,
  nutritionDaySchema, nutritionTargetsSchema, profileSchema, progressEntrySchema, sendCoachMessageResponseSchema,
  statusSignalSchema, todaySchema, trainingPlanSchema, workoutSchema, workoutSetSchema, workoutSummarySchema,
} from '@linesfit/contracts';
import { createMockApi } from '@/lib/api/mock';
import { ApiError } from '@/lib/api/errors';
import { localIsoDate } from '@/lib/format';
import { helixData } from '@/components/hologram/geometry';

const NOW = new Date(2026, 11, 25, 15, 0, 0); // sexta, 25/12/2026 15:00 local
const make = () => createMockApi({ latencyMs: 0, storage: null, now: () => NOW, seed: 7 });

describe('mock api: dados da conta demo passam nos schemas', () => {
  let api: ReturnType<typeof make>;
  beforeEach(() => { api = make(); });

  it('todas as leituras respeitam os contratos', async () => {
    healthResponseSchema.parse(await api.health());
    meSchema.parse(await api.me());
    profileSchema.parse(await api.getProfile());
    trainingPlanSchema.parse(await api.activePlan());
    trainingPlanSchema.array().parse(await api.listPlans());
    exerciseSchema.array().parse(await api.exercises());
    todaySchema.parse(await api.today());
    workoutSummarySchema.array().parse(await api.listWorkouts());
    progressEntrySchema.array().parse(await api.listProgress());
    expect(await api.todayCheckIn()).toBeNull();
    nutritionTargetsSchema.parse(await api.nutritionTargets());
    nutritionDaySchema.parse(await api.nutritionDay(localIsoDate(NOW)));
    foodSchema.array().parse(await api.foods('arroz'));
    statusSignalSchema.array().length(4).parse(await api.status());
    bodyInsightsSchema.parse(await api.body());
    coachMessageSchema.array().parse(await api.coachMessages({ limit: 10 }));
    coachProposalSchema.array().parse(await api.proposals());
    coachNoteSchema.array().parse(await api.notes());
    exportSchema.parse(await api.export());
  });

  it('semeia um usuário intermediário com 6 semanas de histórico realista', async () => {
    const profile = await api.getProfile();
    expect(profile.interview?.goal).toBe('hypertrophy');
    expect(profile.interview?.experience).toBe('intermediate');
    const plan = await api.activePlan();
    expect(plan?.content.split).toBe('ABC');
    const workouts = await api.listWorkouts();
    expect(workouts.length).toBeGreaterThanOrEqual(18);
    const pending = await api.proposals('pending');
    expect(pending.length).toBeGreaterThanOrEqual(1);
    expect(pending.length).toBeLessThanOrEqual(2);
    const body = await api.body();
    expect(body.muscles).toHaveLength(11);
    expect(body.lines.map((l) => l.id)).toEqual(['strength', 'weight', 'nutrition', 'recovery']);
    expect(body.first?.date).not.toBe(body.current?.date);
    const foods = await api.foods('feijao');
    expect(foods.some((f) => f.name.includes('Feijão'))).toBe(true);
  });

  it('fluxo de treino: iniciar, registrar série, concluir e receber resposta do coach', async () => {
    const today = await api.today();
    const day = today.nextWorkout!.day;
    const w = workoutSchema.parse(await api.startWorkout({ dayKey: day.key }));
    expect(w.status).toBe('in_progress');
    expect(w.suggestions).toHaveLength(day.exercises.length);
    const ex = day.exercises[0]!;
    const set = workoutSetSchema.parse(await api.logSet(w.id, { exerciseId: ex.exerciseId, setNumber: 1, loadKg: 60, repetitions: 10, rpe: 8 }));
    expect((await api.getWorkout(w.id)).sets).toHaveLength(1);
    await api.deleteSet(w.id, set.id);
    expect((await api.getWorkout(w.id)).sets).toHaveLength(0);
    await api.logSet(w.id, { exerciseId: ex.exerciseId, setNumber: 1, loadKg: 60, repetitions: 10, rpe: null });
    expect((await api.today()).nextWorkout?.inProgressWorkoutId).toBe(w.id);
    const done = workoutSchema.parse(await api.completeWorkout(w.id, { perceivedEffort: 8, notes: '' }));
    expect(done.status).toBe('completed');
    const msgs = await api.coachMessages({ limit: 5 });
    expect(msgs[msgs.length - 1]?.trigger).toBe('post_workout');
    expect((await api.today()).nextWorkout?.completedToday).toBe(true);
  });

  it('check-in ajusta o treino do dia', async () => {
    const c = checkInSchema.parse(await api.checkIn({ sleepQuality: 1, energy: 2, soreness: 3, stress: 3, painLocations: [], notes: '' }));
    expect(c.date).toBe(localIsoDate(NOW));
    const t = await api.today();
    expect(t.checkIn?.id).toBe(c.id);
    expect(t.nextWorkout?.adjustedForCheckIn).toMatch(/série a menos/);
  });

  it('aceitar proposta gera nova versão do plano com a troca aplicada', async () => {
    const before = await api.activePlan();
    const p = (await api.proposals('pending')).find((x) => x.payload.type === 'swap_exercise')!;
    const r = decideProposalResponseSchema.parse(await api.acceptProposal(p.id));
    expect(r.proposal.status).toBe('accepted');
    expect(r.plan?.version).toBe((before?.version ?? 0) + 1);
    if (p.payload.type === 'swap_exercise') {
      const ids = r.plan!.content.days.flatMap((d) => d.exercises.map((e) => e.exerciseId));
      expect(ids).toContain(p.payload.toExerciseId);
      expect(ids).not.toContain(p.payload.fromExerciseId);
    }
    await expect(api.acceptProposal(p.id)).rejects.toMatchObject({ status: 409 });
    const other = (await api.proposals('pending'))[0];
    if (other) expect((await api.rejectProposal(other.id)).proposal.status).toBe('rejected');
  });

  it('coach offline responde relatos e cria proposta/nota quando cabe', async () => {
    const r = sendCoachMessageResponseSchema.parse(await api.sendCoach('Dormi mal essa noite'));
    expect(r.mode).toBe('offline');
    expect(r.messages).toHaveLength(2);
    expect(r.messages[1]!.content).toMatch(/sono/i);
    const urgent = await api.sendCoach('Estou com dor no peito e falta de ar');
    expect(urgent.messages[1]!.safety).toBe('urgent');
    const notesBefore = (await api.notes()).length;
    await api.sendCoach('Senti dor no joelho no agachamento');
    expect((await api.notes()).length).toBe(notesBefore + 1);
    const review = sendCoachMessageResponseSchema.parse(await api.weeklyReview());
    expect(review.messages[0]!.trigger).toBe('weekly_review');
  });

  it('refeições: criar, somar no dia, apagar e analisar foto', async () => {
    const date = localIsoDate(NOW);
    const before = await api.nutritionDay(date);
    const meal = mealSchema.parse(await api.createMeal({ mealType: 'snack', source: 'manual', items: [{ name: 'Banana', foodId: 'banana', grams: 100, portionDescription: '', energyKcal: 98, proteinGrams: 1.3, carbohydrateGrams: 26, fatGrams: 0.1, confidence: 'high' }] }));
    const after = await api.nutritionDay(date);
    expect(after.totals.energyKcal).toBe(before.totals.energyKcal + 98);
    await api.deleteMeal(meal.id);
    expect((await api.nutritionDay(date)).meals).toHaveLength(before.meals.length);
    const img = 'a'.repeat(500);
    const ok = mealAnalysisSchema.parse(await api.analyzeMeal({ imageBase64: img, mimeType: 'image/jpeg', hint: '' }));
    expect(ok.status).toBe('complete');
    expect(ok.items.length).toBeGreaterThan(0);
    const off = await api.analyzeMeal({ imageBase64: img, mimeType: 'image/jpeg', hint: 'offline' });
    expect(off.status).toBe('unavailable');
  });

  it('progresso e memória', async () => {
    const e = progressEntrySchema.parse(await api.addProgress({ weightKg: 79.1, measurements: { waistCm: 82.5 }, notes: '' }));
    expect(e.weightKg).toBe(79.1);
    const body = await api.body();
    expect(body.current?.measurements.waistCm).toBe(82.5);
    const notes = await api.notes();
    await api.deleteNote(notes[0]!.id);
    expect((await api.notes()).length).toBe(notes.length - 1);
  });
});

describe('mock api: sessão e onboarding', () => {
  it('logout bloqueia com 401 e login restaura', async () => {
    const api = make();
    await api.logout();
    const err = await api.me().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    const me = await api.login({ email: 'demo@linesfit.app', password: 'linesfit' });
    expect(me.onboardingCompleted).toBe(true);
  });

  it('nova conta passa pelo onboarding até gerar o plano', async () => {
    const api = make();
    const me = await api.register({ email: 'nova@ex.com', password: '12345678', displayName: 'Bia', acceptedTerms: true });
    expect(me.onboardingCompleted).toBe(false);
    expect(await api.activePlan()).toBeNull();
    todaySchema.parse(await api.today());
    expect((await api.status()).every((s) => s.level === 'insufficient_data')).toBe(true);
    await api.putProfile({
      goal: 'fat_loss', experience: 'beginner', daysPerWeek: 3, sessionMinutes: 45, equipment: 'home_dumbbells',
      sex: 'female', birthYear: 1995, heightCm: 165, weightKg: 68, activityLevel: 'light',
    });
    const plan = trainingPlanSchema.parse(await api.generatePlan());
    expect(plan.status).toBe('active');
    expect((await api.me()).onboardingCompleted).toBe(true);
    const targets = await api.nutritionTargets();
    expect(targets!.energyKcal).toBeLessThan(targets!.tdeeKcal);
    bodyInsightsSchema.parse(await api.body());
    await api.deleteAccount();
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
  });
});

describe('mock api: comportamentos alinhados à API real', () => {
  it('updateMe altera nome e fuso; fuso inválido → 400', async () => {
    const api = make();
    const me = meSchema.parse(await api.updateMe({ displayName: 'Alex R.', timezone: 'America/Recife' }));
    expect(me.timezone).toBe('America/Recife');
    await expect(api.updateMe({ timezone: 'Lua/Base' })).rejects.toMatchObject({ status: 400 });
  });
  it('análise de foto exige consentimento ai_analysis (403)', async () => {
    const api = make();
    await api.consent({ purpose: 'ai_analysis', decision: 'revoked', documentVersion: '1.0' });
    await expect(api.analyzeMeal({ imageBase64: 'a'.repeat(500), mimeType: 'image/jpeg', hint: '' })).rejects.toMatchObject({ status: 403 });
    await api.consent({ purpose: 'ai_analysis', decision: 'granted', documentVersion: '1.0' });
    expect((await api.analyzeMeal({ imageBase64: 'a'.repeat(500), mimeType: 'image/jpeg', hint: '' })).status).toBe('complete');
  });
  it('iniciar outro dia com treino em andamento → 409; mesmo dia → devolve o existente', async () => {
    const api = make();
    const t = await api.today();
    const key = t.nextWorkout!.day.key;
    const w1 = await api.startWorkout({ dayKey: key });
    expect((await api.startWorkout({ dayKey: key })).id).toBe(w1.id);
    const other = key === 'A' ? 'B' : 'A';
    await expect(api.startWorkout({ dayKey: other })).rejects.toMatchObject({ status: 409 });
    await api.cancelWorkout(w1.id);
    expect((await api.today()).nextWorkout!.inProgressWorkoutId).toBeNull();
    expect((await api.startWorkout({ dayKey: other })).id).not.toBe(w1.id);
  });
});

describe('hélices do holograma', () => {
  it('sem pontos → sem caminho e sem esferas; com pontos → uma esfera por registro', () => {
    const data = helixData([
      { id: 'strength', label: 'Força', unit: 'kg', trend: 'up', favorable: true, points: [{ date: '2026-11-01', value: 200 }, { date: '2026-12-01', value: 220 }] },
      { id: 'weight', label: 'Peso', unit: 'kg', trend: 'unknown', favorable: null, points: [] },
      { id: 'nutrition', label: 'Nutrição', unit: '%', trend: 'unknown', favorable: null, points: [{ date: '2026-11-15', value: 95 }] },
    ]);
    expect(data[0]!.points).toHaveLength(2);
    expect(data[0]!.path.length).toBeGreaterThan(10);
    expect(data[1]!.points).toHaveLength(0);
    expect(data[1]!.path).toHaveLength(0);
    expect(data[2]!.points).toHaveLength(1);
    expect(data[2]!.path).toHaveLength(0);
    // tempo sobe: ponto mais recente fica mais alto
    expect(data[0]!.points[1]!.position[1]).toBeGreaterThan(data[0]!.points[0]!.position[1]);
  });
});
