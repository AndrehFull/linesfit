import { randomUUID } from 'node:crypto';
import type { CheckIn, Interview, Meal, NutritionTargets, PlanExercise, ProgressEntry, TrainingPlan, TrainingPlanContent, Workout, WorkoutSet } from '@linesfit/contracts';
import type { CoachContext, CoachToolHandlers, HistoryInput, NoteDraft, ProposalDraft } from '../src/types.js';
import { findExercise } from '../src/catalog.js';
import { generateTrainingPlan } from '../src/plan.js';

export const NOW = new Date('2026-12-23T15:00:00.000Z'); // quarta-feira, 12:00 em São Paulo
export const TZ = 'America/Sao_Paulo';
export const DAY = 86_400_000;

export function daysAgo(n: number, base = NOW): string {
  return new Date(base.getTime() - n * DAY).toISOString();
}

export function interview(overrides: Partial<Interview> = {}): Interview {
  return {
    goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 4, sessionMinutes: 60, equipment: 'full_gym',
    preferredExercises: [], avoidedExercises: [], injuries: '', hasMedicalClearance: true, sex: 'male', birthYear: 1990,
    heightCm: 178, weightKg: 80, activityLevel: 'moderate', dietaryRestrictions: '', mealsPerDay: 4, measurements: {},
    ...overrides,
  };
}

export function plan(content?: TrainingPlanContent, createdDaysAgo = 10, iv = interview()): TrainingPlan {
  return { id: randomUUID(), version: 1, status: 'active', rationale: 'teste', content: content ?? generateTrainingPlan(iv).content, createdAt: daysAgo(createdDaysAgo) };
}

export interface SetSpec { load: number | null; reps: number; rpe?: number | null }

export function workout(at: string, exercises: Record<string, SetSpec[]>, extra: Partial<Workout> = {}): Workout {
  const sets: WorkoutSet[] = [];
  let position = 0;
  for (const [exerciseId, specs] of Object.entries(exercises)) {
    specs.forEach((s, idx) => {
      sets.push({
        id: randomUUID(), exerciseId, exerciseName: findExercise(exerciseId)?.name ?? exerciseId, position, setNumber: idx + 1,
        loadKg: s.load, repetitions: s.reps, rpe: s.rpe ?? null, completedAt: at,
      });
    });
    position++;
  }
  return {
    id: randomUUID(), planId: null, dayKey: 'A', name: 'Treino A', status: 'completed', startedAt: new Date(new Date(at).getTime() - 3_600_000).toISOString(),
    completedAt: at, perceivedEffort: null, notes: null, sets, plannedExercises: [], suggestions: [], ...extra,
  };
}

export function checkIn(date: string, overrides: Partial<CheckIn> = {}): CheckIn {
  return { id: randomUUID(), date, createdAt: `${date}T10:00:00.000Z`, sleepQuality: 4, energy: 4, soreness: 2, stress: 3, painLocations: [], notes: '', ...overrides };
}

export function weighIn(at: string, weightKg: number | null): ProgressEntry {
  return { id: randomUUID(), recordedAt: at, weightKg, measurements: {}, notes: null };
}

export function meal(at: string, kcal: number, protein = 30): Meal {
  return {
    id: randomUUID(), eatenAt: at, mealType: 'lunch', source: 'manual', energyKcal: kcal, proteinGrams: protein, carbohydrateGrams: 50, fatGrams: 20,
    items: [{ id: randomUUID(), name: 'PF', portionDescription: '', energyKcal: kcal, proteinGrams: protein, carbohydrateGrams: 50, fatGrams: 20, confidence: 'high' }],
  };
}

export const TARGETS: NutritionTargets = { energyKcal: 2500, proteinGrams: 160, carbohydrateGrams: 280, fatGrams: 70, tdeeKcal: 2600, method: 'formula', explanation: 'teste' };

export function history(overrides: Partial<HistoryInput> = {}): HistoryInput {
  return { now: NOW, timezone: TZ, interview: interview(), activePlan: null, workouts: [], progress: [], checkIns: [], meals: [], nutritionTargets: null, ...overrides };
}

export function pe(exerciseId: string, sets = 3, repMin = 8, repMax = 12): PlanExercise {
  return { exerciseId, name: findExercise(exerciseId)?.name ?? exerciseId, sets, repMin, repMax, restSeconds: 90 };
}

export function localDateOf(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
}

export function coachContext(overrides: Partial<CoachContext> = {}): CoachContext {
  return {
    trigger: 'user_message', now: NOW, timezone: TZ, displayName: 'André Teste', interview: interview(), activePlan: plan(),
    signals: [], alerts: [], notes: [], recentMessages: [], todayCheckIn: null,
    nutritionToday: { targets: TARGETS, energyKcal: 1200, proteinGrams: 70 },
    ...overrides,
  };
}

export interface RecordingTools extends CoachToolHandlers {
  proposals: ProposalDraft[];
  notes: NoteDraft[];
  flags: Array<{ rule: string; severity: string; context: string }>;
  calls: string[];
  meals: Array<Parameters<CoachToolHandlers['logMeal']>[0]>;
}

export function recordingTools(overrides: Partial<CoachToolHandlers> = {}): RecordingTools {
  const proposals: ProposalDraft[] = [];
  const notes: NoteDraft[] = [];
  const flags: RecordingTools['flags'] = [];
  const calls: string[] = [];
  const meals: RecordingTools['meals'] = [];
  let n = 0;
  const base: CoachToolHandlers = {
    async getRecentWorkouts() { calls.push('getRecentWorkouts'); return [workout(daysAgo(1), { 'barbell-bench-press': [{ load: 60, reps: 10, rpe: 8 }] })]; },
    async getExerciseHistory() { calls.push('getExerciseHistory'); return [{ date: '2026-12-20', topSet: '60 kg × 10', e1rm: 80 }]; },
    async getPeriodSummary() { calls.push('getPeriodSummary'); return []; },
    async searchHistory() { calls.push('searchHistory'); return []; },
    async getProgress() { calls.push('getProgress'); return [weighIn(daysAgo(1), 80)]; },
    async getNutritionDay() { calls.push('getNutritionDay'); return { energyKcal: 1500, proteinGrams: 90, carbohydrateGrams: 150, fatGrams: 50, targets: TARGETS }; },
    async logMeal(m) { calls.push('logMeal'); meals.push(m); return { id: `meal-${++n}`, duplicate: false }; },
    async getMenu() { return []; },
    async draftMenuChange() { return { ok: false as const, error: 'sem cardápio neste teste' }; },
    async getMealHistory() { return { daysLogged: 0, avgKcal: null, avgProteinG: null, days: [], topFoods: [] }; },
    async findMeal() { return null; },
    async findOpenWorkout() { return null; },
    async logProgress() { return { id: 'progress', updated: false }; },
    async logCheckIn() { return { missing: ['sono'] }; },
    async getCheckIns() { calls.push('getCheckIns'); return [checkIn('2026-12-23')]; },
    async getActivePlan() { calls.push('getActivePlan'); return null; },
    async getMetrics() { calls.push('getMetrics'); return { signals: [], alerts: [], muscles: [] }; },
    async saveMemoryNote(note) { calls.push('saveMemoryNote'); notes.push(note); return { id: `note-${++n}` }; },
    async createProposal(p) { calls.push('createProposal'); proposals.push(p); return { id: `prop-${++n}` }; },
    async flagSafety(args) { calls.push('flagSafety'); flags.push(args); },
  };
  return Object.assign(base, overrides, { proposals, notes, flags, calls, meals });
}
