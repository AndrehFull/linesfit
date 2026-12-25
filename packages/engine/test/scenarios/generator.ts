/**
 * Gerador de históricos sintéticos realistas para avaliar o coach (cenários de 0–12 semanas).
 *
 * Modelo de desempenho: cada exercício tem uma "capacidade" (e1RM real) que evolui por uma função do cenário.
 * O usuário segue as cargas sugeridas pelo próprio engine (suggestLoads) e faz o máximo de reps até ficar a
 * `rir` repetições da falha, limitado ao topo da faixa. O RPE registrado sai da distância até a falha.
 * Tudo é determinístico (PRNG com semente), então os snapshots são estáveis.
 */
import type {
  CheckIn, Exercise, Interview, Meal, NutritionTargets, PainLocation, PlanExercise, ProgressEntry, TrainingPlan, Workout, WorkoutSet,
} from '@linesfit/contracts';
import type { HistoryInput } from '../../src/types.js';
import { TIMED_EXERCISES, findExercise } from '../../src/catalog.js';
import { generateTrainingPlan } from '../../src/plan.js';
import { suggestLoads } from '../../src/progression.js';
import { computeNutritionTargets } from '../../src/nutrition.js';

export const DAY_MS = 86_400_000;
export const SCENARIO_TZ = 'America/Sao_Paulo';
/** domingo 20/12/2026, 20:00 em São Paulo (horário da revisão semanal) */
export const SCENARIO_NOW = new Date('2026-12-20T23:00:00.000Z');

/* ------------------------------ PRNG ------------------------------ */

export type Rng = () => number;

export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function uuidFactory(rng: Rng): () => string {
  const hex = (n: number): string => Array.from({ length: n }, () => Math.floor(rng() * 16).toString(16)).join('');
  return () => `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + Math.floor(rng() * 4)).toString(16)}${hex(3)}-${hex(12)}`;
}

/* --------------------------- calendário --------------------------- */

/** instante de um dia relativo ao "hoje" do cenário, num horário local de São Paulo (UTC−3) */
export function at(daysAgo: number, localHour = 19, now = SCENARIO_NOW): string {
  const todayLocal = new Date(now.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
  const base = Date.parse(`${todayLocal}T00:00:00.000Z`) + 3 * 3_600_000; // meia-noite local em UTC
  return new Date(base - daysAgo * DAY_MS + localHour * 3_600_000).toISOString();
}

export function localDay(daysAgo: number, now = SCENARIO_NOW): string {
  return at(daysAgo, 12, now).slice(0, 10);
}

/** dias da semana de treino (0 = segunda) por frequência */
const WEEKDAYS: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] };

/** dias (daysAgo) de treino desde `fromDaysAgo` até hoje, seguindo a agenda semanal */
export function scheduleDays(daysPerWeek: number, fromDaysAgo: number, now = SCENARIO_NOW): number[] {
  const weekdays = WEEKDAYS[daysPerWeek] ?? WEEKDAYS[4]!;
  const out: number[] = [];
  for (let d = fromDaysAgo; d >= 0; d--) {
    const wd = (new Date(at(d, 12, now)).getUTCDay() + 6) % 7;
    if (weekdays.includes(wd)) out.push(d);
  }
  return out;
}

/* ------------------------ modelo de força ------------------------- */

/** e1RM típico / peso corporal para um homem intermediário */
const STRENGTH_RATIO: Record<string, number> = {
  'barbell-bench-press': 1.0, 'incline-barbell-bench-press': 0.85, 'dumbbell-bench-press': 0.38, 'incline-dumbbell-press': 0.34,
  'machine-chest-press': 1.0, 'chest-dip': 0.3, 'barbell-row': 0.9, 'lat-pulldown': 0.85, 'seated-cable-row': 0.85, 'machine-row': 0.85,
  'one-arm-dumbbell-row': 0.4, 'chest-supported-dumbbell-row': 0.3, 'overhead-press': 0.62, 'dumbbell-shoulder-press': 0.25,
  'machine-shoulder-press': 0.6, 'barbell-back-squat': 1.3, 'leg-press': 2.6, 'hack-squat': 1.5, 'goblet-squat': 0.45,
  'bulgarian-split-squat': 0.3, 'romanian-deadlift': 1.2, 'conventional-deadlift': 1.6, 'hip-thrust': 1.6, 'leg-extension': 0.8,
  'lying-leg-curl': 0.6, 'seated-leg-curl': 0.65, 'standing-calf-raise': 1.3, 'lateral-raise': 0.14, 'cable-lateral-raise': 0.1,
  'face-pull': 0.35, 'barbell-curl': 0.45, 'dumbbell-curl': 0.18, 'cable-curl': 0.35, 'triceps-pushdown': 0.45, 'skull-crusher': 0.4,
  'cable-crunch': 0.6, 'cable-crossover': 0.2, 'dumbbell-fly': 0.15, 'rear-delt-fly': 0.1, 'hammer-curl': 0.2,
};

export function baseCapacity(e: Exercise, iv: Interview): number {
  const ratio = STRENGTH_RATIO[e.id] ?? (e.kind === 'compound' ? 0.7 : 0.3);
  const level = iv.experience === 'beginner' ? 0.6 : iv.experience === 'advanced' ? 1.3 : 1;
  const sex = iv.sex === 'female' ? 0.6 : 1;
  return ratio * iv.weightKg * level * sex;
}

function roundTo(v: number, step: number): number {
  return Math.max(step, Math.round(v / step) * step);
}

export interface PerfContext {
  exercise: Exercise;
  pe: PlanExercise;
  daysAgo: number;
  /** dias desde o início do histórico */
  dayIndex: number;
  /** semana desde o início (0-based) */
  week: number;
}

export interface WorkoutModel {
  /** multiplicador da capacidade (1 = linha de base) */
  capacity: (c: PerfContext) => number;
  /** reps em reserva que o usuário deixa (0 = até a falha) */
  rir: (c: PerfContext) => number;
}

export const steadyProgress = (weeklyPct: number, rir = 2): WorkoutModel => ({
  capacity: (c) => (1 + weeklyPct / 100) ** (c.dayIndex / 7),
  rir: () => rir,
});

/* --------------------------- construtor --------------------------- */

export interface ScenarioSpec {
  seed: number;
  interview: Interview;
  now?: Date;
  /** idade do plano ativo em dias (null = sem plano) */
  planAgeDays: number | null;
  /** dias (daysAgo) com treino concluído; padrão: agenda completa desde o início do plano */
  trainingDays?: number[];
  model?: WorkoutModel;
  /** check-ins: dia → valores (retorne null para não fazer check-in) */
  checkIn?: (daysAgo: number, rng: Rng) => Partial<CheckIn> | null;
  /** peso (kg) por dia; null = não pesou */
  weight?: (daysAgo: number, rng: Rng) => number | null;
  /** fração da meta de kcal consumida (registrada) por dia; null = não registrou */
  intake?: (daysAgo: number, rng: Rng) => number | null;
  /** quantos dias de histórico gerar para check-ins/peso/refeições (padrão: idade do plano) */
  historyDays?: number;
}

export interface BuiltScenario {
  history: HistoryInput;
  /** metas iniciais (fórmula, no início do histórico) — são as metas "ativas" do usuário */
  initialTargets: NutritionTargets;
}

export function buildScenario(spec: ScenarioSpec): BuiltScenario {
  const rng = mulberry32(spec.seed);
  const uuid = uuidFactory(rng);
  const now = spec.now ?? SCENARIO_NOW;
  const iv = spec.interview;
  const historyDays = spec.historyDays ?? spec.planAgeDays ?? 0;

  const plan: TrainingPlan | null = spec.planAgeDays === null ? null : {
    id: uuid(), version: 1, status: 'active', rationale: 'gerado pelo engine', content: generateTrainingPlan(iv).content,
    createdAt: at(spec.planAgeDays, 6, now),
  };

  /* treinos */
  const workouts: Workout[] = [];
  if (plan) {
    const model = spec.model ?? steadyProgress(1);
    const days = spec.trainingDays ?? scheduleDays(iv.daysPerWeek, spec.planAgeDays ?? 0, now);
    const ordered = [...days].sort((a, b) => b - a); // mais antigo → mais recente
    const caps = new Map<string, number>();
    let dayCursor = 0;
    for (const d of ordered) {
      if (d === 0 && now.getTime() < Date.parse(at(0, 20, now))) continue; // treino de hoje ainda não aconteceu
      const planDay = plan.content.days[dayCursor % plan.content.days.length]!;
      dayCursor++;
      const completedAt = at(d, 20, now);
      const sets: WorkoutSet[] = [];
      planDay.exercises.forEach((pe, position) => {
        const exercise = findExercise(pe.exerciseId);
        if (!exercise) return;
        const dayIndex = historyDays - d;
        const c: PerfContext = { exercise, pe, daysAgo: d, dayIndex, week: Math.floor(dayIndex / 7) };
        const noise = 1 + (rng() - 0.5) * 0.03;
        if (!caps.has(exercise.id)) caps.set(exercise.id, baseCapacity(exercise, iv));
        const cap = (caps.get(exercise.id) ?? 1) * model.capacity(c) * noise;
        const rir = Math.round(model.rir(c));
        const asOf = new Date(Date.parse(completedAt) - 2 * 3_600_000);
        const [suggestion] = suggestLoads([pe], workouts, asOf);
        for (let k = 0; k < pe.sets; k++) {
          let load: number | null;
          let reps: number;
          let rpe: number | null;
          if (exercise.loadStepKg === 0 || TIMED_EXERCISES.has(exercise.id)) {
            load = null;
            const prev = suggestion?.repTarget ?? pe.repMin;
            reps = Math.max(1, Math.min(pe.repMax, prev - Math.floor(k * 0.5)));
            rpe = Math.min(10, 8 + (2 - rir) * 0.5);
          } else {
            const step = exercise.loadStepKg >= 2.5 ? 2.5 : exercise.loadStepKg >= 2 ? 2 : 1;
            load = suggestion?.loadKg ?? roundTo(cap / (1 + (pe.repMin + 2 + rir) / 30), step);
            const maxReps = Math.floor(30 * (cap / load - 1) - k * 0.7);
            reps = Math.max(1, Math.min(pe.repMax, maxReps - rir));
            rpe = Math.max(6, Math.min(10, Math.round((10 - Math.max(0, maxReps - reps)) * 2) / 2));
          }
          sets.push({
            id: uuid(), exerciseId: exercise.id, exerciseName: exercise.name, position, setNumber: k + 1,
            loadKg: load, repetitions: reps, rpe, completedAt,
          });
        }
      });
      workouts.push({
        id: uuid(), planId: plan.id, dayKey: planDay.key, name: planDay.name, status: 'completed',
        startedAt: new Date(Date.parse(completedAt) - 3_600_000).toISOString(), completedAt,
        perceivedEffort: null, notes: null, sets, plannedExercises: planDay.exercises, suggestions: [],
      });
    }
  }

  /* metas iniciais (fórmula com o peso da entrevista) */
  const initialTargets = computeNutritionTargets(iv, { progress: [], meals: [], now: new Date(now.getTime() - historyDays * DAY_MS) });

  /* check-ins, pesagens, refeições */
  const checkIns: CheckIn[] = [];
  const progress: ProgressEntry[] = [];
  const meals: Meal[] = [];
  for (let d = historyDays; d >= 0; d--) {
    const ci = spec.checkIn?.(d, rng);
    if (ci) {
      checkIns.push({
        id: uuid(), date: localDay(d, now), createdAt: at(d, 7, now), sleepQuality: 4, energy: 4, soreness: 2, stress: 3,
        painLocations: [] as PainLocation[], notes: '', ...ci,
      });
    }
    const kg = spec.weight?.(d, rng);
    if (kg !== null && kg !== undefined) {
      progress.push({ id: uuid(), recordedAt: at(d, 7, now), weightKg: Math.round(kg * 10) / 10, measurements: {}, notes: null });
    }
    const frac = spec.intake?.(d, rng);
    if (frac !== null && frac !== undefined) {
      const kcal = initialTargets.energyKcal * frac;
      const protein = initialTargets.proteinGrams * Math.min(1.05, frac + (rng() - 0.5) * 0.08);
      const split: Array<[Meal['mealType'], number, number]> = [['breakfast', 0.25, 8], ['lunch', 0.35, 12], ['snack', 0.15, 16], ['dinner', 0.25, 20]];
      for (const [mealType, share, hour] of split) {
        if (d === 0 && hour > 20) continue;
        const e = Math.round(kcal * share);
        const p = Math.round(protein * share);
        const fat = Math.round((e * 0.28) / 9);
        const carbs = Math.max(0, Math.round((e - p * 4 - fat * 9) / 4));
        meals.push({
          id: uuid(), eatenAt: at(d, hour, now), mealType, source: 'manual', energyKcal: e, proteinGrams: p, carbohydrateGrams: carbs, fatGrams: fat,
          items: [{ id: uuid(), name: 'Refeição registrada', portionDescription: '', energyKcal: e, proteinGrams: p, carbohydrateGrams: carbs, fatGrams: fat, confidence: 'high' }],
        });
      }
    }
  }

  const history: HistoryInput = {
    now, timezone: SCENARIO_TZ, interview: iv, activePlan: plan, workouts, progress, checkIns, meals,
    nutritionTargets: initialTargets,
  };
  return { history, initialTargets };
}

/* ------------------------- funções auxiliares ------------------------- */

/** peso com tendência linear por fases (%/semana) + ruído diário (±0,4 kg); pesa 3x/semana */
export function weightCurve(startKg: number, phases: Array<{ fromDaysAgo: number; weeklyPct: number }>, historyDays: number, noiseKg = 0.4) {
  return (daysAgo: number, rng: Rng): number | null => {
    const wd = (new Date(at(daysAgo, 12)).getUTCDay() + 6) % 7;
    const weighDay = wd === 0 || wd === 2 || wd === 4;
    const noise = (rng() - 0.5) * 2 * noiseKg;
    if (!weighDay) return null;
    let kg = startKg;
    for (let d = historyDays; d > daysAgo; d--) {
      const phase = [...phases].sort((a, b) => b.fromDaysAgo - a.fromDaysAgo).filter((p) => p.fromDaysAgo >= d).pop() ?? phases[0]!;
      kg *= 1 + phase.weeklyPct / 100 / 7;
    }
    return kg + noise;
  };
}
