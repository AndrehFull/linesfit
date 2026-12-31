import type { CheckIn, LoadSuggestion, PlanExercise, TrainingPlanContent, Workout, WorkoutSet } from '@linesfit/contracts';
import { EXERCISES, ON_REQUEST_ONLY, findExercise } from './catalog.js';
import { JOINT_LABELS, completedWorkouts, fmt, type JointRegion } from './util.js';

type PlanDayT = TrainingPlanContent['days'][number];

export interface ExerciseSession { workout: Workout; date: string; sets: WorkoutSet[] }

function isPerformedSet(s: WorkoutSet): boolean {
  return s.repetitions !== null && s.repetitions > 0;
}

/** completed sessions containing the exercise, oldest → newest */
export function exerciseSessions(exerciseId: string, workouts: Workout[]): ExerciseSession[] {
  return completedWorkouts(workouts)
    .map((w) => ({
      workout: w,
      date: w.completedAt ?? w.startedAt,
      sets: w.sets.filter((s) => s.exerciseId === exerciseId && isPerformedSet(s)).sort((a, b) => a.setNumber - b.setNumber),
    }))
    .filter((s) => s.sets.length > 0);
}

/** "52 kg × 10, 10, 9" | "50 kg × 10, 52,5 kg × 8" | "peso corporal × 12, 10" */
export function formatPerformance(sets: WorkoutSet[]): string | null {
  const performed = sets.filter(isPerformedSet);
  if (performed.length === 0) return null;
  const loadLabel = (l: number | null): string => (l === null || l === 0 ? 'peso corporal' : `${fmt(l, 2)} kg`);
  const groups: Array<{ label: string; reps: number[] }> = [];
  for (const s of performed) {
    const label = loadLabel(s.loadKg);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.reps.push(s.repetitions ?? 0);
    else groups.push({ label, reps: [s.repetitions ?? 0] });
  }
  return groups.map((g) => `${g.label} × ${g.reps.join(', ')}`).join(', ');
}

function roundToStep(value: number, step: number): number {
  const s = step > 0 ? Math.min(step, 2.5) : 0.5;
  return Math.max(0, Math.round(value / s) * s);
}

function workingSets(sets: WorkoutSet[]): { load: number; sets: WorkoutSet[] } {
  const load = Math.max(...sets.map((s) => s.loadKg ?? 0));
  return { load, sets: sets.filter((s) => (s.loadKg ?? 0) === load) };
}

/** days without the exercise after which loads are reduced (detraining) and by how much */
export const DETRAINING_STEPS: ReadonlyArray<{ days: number; factor: number }> = [
  { days: 56, factor: 0.7 },
  { days: 28, factor: 0.8 },
  { days: 14, factor: 0.9 },
];

/**
 * Double progression per exercise. `now` (default: current time) is used only to detect long breaks:
 * ≥ 14 days without the exercise → restart ~10% lighter (≥ 28 d: −20%; ≥ 56 d: −30%).
 */
export function suggestLoads(planExercises: PlanExercise[], workouts: Workout[], now: Date = new Date()): LoadSuggestion[] {
  return planExercises.map((pe) => suggestForExercise(pe, workouts, now));
}

/** reps expected at a new load, keeping the same estimated max (Epley) and ~2 reps in reserve */
function repsAtNewLoad(oldLoad: number, oldReps: number, newLoad: number, pe: PlanExercise): number {
  const e1rm = oldLoad * (1 + (oldReps + 2) / 30);
  const reps = Math.floor(30 * (e1rm / newLoad - 1)) - 2;
  return Math.max(pe.repMin, Math.min(pe.repMax - 1, reps));
}

function suggestForExercise(pe: PlanExercise, workouts: Workout[], now: Date): LoadSuggestion {
  const sessions = exerciseSessions(pe.exerciseId, workouts);
  const last = sessions[sessions.length - 1];
  if (!last) {
    return { exerciseId: pe.exerciseId, loadKg: null, repTarget: pe.repMin, reason: `Primeira vez: escolha uma carga que permita ${pe.repMin}–${pe.repMax} reps sobrando 2–3 no tanque (RPE ~7). A partir dela eu ajusto.`, lastPerformance: null };
  }
  const lastPerformance = formatPerformance(last.sets);
  const exercise = findExercise(pe.exerciseId);
  const step = exercise ? (exercise.loadStepKg > 0 ? exercise.loadStepKg : exercise.kind === 'compound' ? 2.5 : 1) : 2.5;
  const work = workingSets(last.sets);
  const reps = work.sets.map((s) => s.repetitions ?? 0);

  const gapDays = Math.floor((now.getTime() - new Date(last.date).getTime()) / 86_400_000);
  const detraining = DETRAINING_STEPS.find((d) => gapDays >= d.days);
  if (detraining) {
    const pctOff = Math.round((1 - detraining.factor) * 100);
    if (work.load <= 0) {
      const target = Math.max(1, Math.round(Math.min(...reps) * detraining.factor));
      return { exerciseId: pe.exerciseId, loadKg: null, repTarget: target, reason: `${gapDays} dias sem este exercício: recomece com ~${pctOff}% menos reps e suba nas próximas sessões.`, lastPerformance };
    }
    const reduced = Math.max(step, roundToStep(work.load * detraining.factor, step));
    return {
      exerciseId: pe.exerciseId, loadKg: reduced, repTarget: Math.min(pe.repMax, pe.repMin + 2),
      reason: `${gapDays} dias sem este exercício: recomece ~${pctOff}% mais leve (${fmt(reduced, 2)} kg em vez de ${fmt(work.load, 2)} kg), parando 2–3 reps antes da falha. Em 2–3 sessões você volta ao nível anterior.`,
      lastPerformance,
    };
  }
  const hitTop = work.sets.length >= Math.min(pe.sets, last.sets.length) && reps.every((r) => r >= pe.repMax);
  const easyEnough = work.sets.every((s) => s.rpe === null || s.rpe <= 8);

  // bodyweight (no external load logged): progress by reps
  if (work.load <= 0) {
    if (hitTop && easyEnough) {
      return { exerciseId: pe.exerciseId, loadKg: null, repTarget: pe.repMax, reason: 'Topo da faixa atingido no peso corporal: adicione carga (mochila/colete) ou use uma variação mais difícil.', lastPerformance };
    }
    const target = Math.min(pe.repMax, Math.max(pe.repMin, Math.min(...reps) + 1));
    return { exerciseId: pe.exerciseId, loadKg: null, repTarget: target, reason: `Peso corporal: busque ${target} reps por série (+1 por sessão até ${pe.repMax}).`, lastPerformance };
  }

  if (hitTop && easyEnough) {
    const next = work.load + step;
    const repTarget = repsAtNewLoad(work.load, Math.min(...reps), next, pe);
    return {
      exerciseId: pe.exerciseId, loadKg: next, repTarget,
      reason: `Você fez ${pe.repMax} reps em todas as séries com folga: suba para ${fmt(next, 2)} kg (+${fmt(step, 2)}) e busque ${repTarget}+ reps.`, lastPerformance,
    };
  }

  const failedMin = (s: ExerciseSession): boolean => workingSets(s.sets).sets.some((x) => (x.repetitions ?? 0) < pe.repMin);
  const prev = sessions[sessions.length - 2];
  if (prev && failedMin(last) && failedMin(prev)) {
    let reduced = roundToStep(work.load * 0.95, step);
    if (reduced >= work.load) reduced = Math.max(0, work.load - (step > 0 ? Math.min(step, 2.5) : 0.5)); // rounding must not cancel the cut
    return {
      exerciseId: pe.exerciseId, loadKg: reduced, repTarget: pe.repMin,
      reason: `Ficou abaixo de ${pe.repMin} reps em 2 sessões seguidas com ${fmt(work.load, 2)} kg: baixe para ${fmt(reduced, 2)} kg e reconstrua até o topo da faixa.`, lastPerformance,
    };
  }

  const target = Math.min(pe.repMax, Math.max(pe.repMin, Math.min(...reps) + 1));
  const reason = hitTop && !easyEnough
    ? `Topo da faixa com ${fmt(work.load, 2)} kg, mas no limite (RPE > 8): repita a carga até sair com folga.`
    : `Repita ${fmt(work.load, 2)} kg e busque ${target} reps em todas as séries (faixa ${pe.repMin}–${pe.repMax}).`;
  return { exerciseId: pe.exerciseId, loadKg: work.load, repTarget: target, reason, lastPerformance };
}

/** human-readable last performance for an exercise */
export function lastPerformance(exerciseId: string, workouts: Workout[]): string | null {
  const sessions = exerciseSessions(exerciseId, workouts);
  const last = sessions[sessions.length - 1];
  return last ? formatPerformance(last.sets) : null;
}

/* ------------------------- check-in adjustments -------------------------- */

export function adjustDayForCheckIn(day: PlanDayT, checkIn: CheckIn | null): { day: PlanDayT; note: string | null } {
  if (!checkIn) return { day, note: null };
  const adjusted: PlanDayT = structuredClone(day);
  const notes: string[] = [];
  const pain = checkIn.painLocations.filter((p): p is JointRegion => p !== 'other');

  if (pain.length > 0) {
    const swapped: string[] = [];
    const removed: string[] = [];
    const used = new Set(adjusted.exercises.map((e) => e.exerciseId));
    const next: typeof adjusted.exercises = [];
    for (const pe of adjusted.exercises) {
      const ex = findExercise(pe.exerciseId);
      if (!ex || !ex.stresses.some((s) => pain.includes(s))) { next.push(pe); continue; }
      // alternative must be available wherever the original is (keeps equipment compatible) and not stress the painful region
      const alt = EXERCISES.find((a) => a.primary === ex.primary && !ON_REQUEST_ONLY.has(a.id) && !used.has(a.id) && !a.stresses.some((s) => pain.includes(s)) && ex.equipment.every((eq) => a.equipment.includes(eq)));
      if (alt) {
        used.add(alt.id);
        swapped.push(`${pe.name} → ${alt.name}`);
        const replaced: typeof pe = { ...pe, exerciseId: alt.id, name: alt.name };
        next.push(replaced);
      } else {
        removed.push(pe.name);
      }
    }
    if (next.length === 0) next.push({ exerciseId: 'dead-bug', name: 'Dead bug', sets: 2, repMin: 8, repMax: 12, restSeconds: 60, notes: 'Treino substituído por mobilidade leve devido à dor.' });
    adjusted.exercises = next;
    if (swapped.length || removed.length) {
      const regions = pain.map((p) => JOINT_LABELS[p]).join(', ');
      const parts = [`Dor relatada (${regions}):`];
      if (swapped.length) parts.push(`troquei ${swapped.join('; ')}.`);
      if (removed.length) parts.push(`removi ${removed.join(', ')}.`);
      parts.push('Se a dor persistir ou piorar, procure um profissional de saúde.');
      notes.push(parts.join(' '));
    }
  }

  if (checkIn.sleepQuality <= 2 && checkIn.energy <= 2) {
    adjusted.exercises = adjusted.exercises.map((e) => ({ ...e, sets: Math.max(1, e.sets - 1) }));
    notes.push('Sono e energia baixos: tirei 1 série de cada exercício hoje. Mantenha a técnica e pare longe da falha.');
  }

  if (notes.length === 0) return { day, note: null };
  adjusted.focus = [...new Set(adjusted.exercises.map((e) => findExercise(e.exerciseId)?.primary).filter((m): m is NonNullable<typeof m> => !!m))];
  if (adjusted.focus.length === 0) adjusted.focus = [...day.focus];
  return { day: adjusted, note: notes.join(' ') };
}
