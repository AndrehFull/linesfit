import type { Exercise, Goal, Interview, MuscleGroup, PlanDay, PlanExercise, ProposalPayload, TrainingPlanContent } from '@linesfit/contracts';
import type { GeneratedPlanDraft } from './types.js';
import { EXERCISES, ON_REQUEST_ONLY, TIMED_EXERCISES, findExercise, isAvoided, isEquipmentCompatible, isPreferred } from './catalog.js';
import { JOINT_LABELS, MUSCLE_LABELS, jointRegionsFromText, weeklyTargetSets, type JointRegion } from './util.js';

/** estimated minutes per working set including rest (spec: ~3 min) */
export const MINUTES_PER_SET = 3;
export const BLOCK_WEEKS = 6;

type Kind = Exercise['kind'];
interface Slot { muscle: MuscleGroup; kind: Kind }
interface DayTemplate { key: string; name: string; slots: Slot[] }

const c = (muscle: MuscleGroup): Slot => ({ muscle, kind: 'compound' });
const i = (muscle: MuscleGroup): Slot => ({ muscle, kind: 'isolation' });

const FULL_A: Omit<DayTemplate, 'key'> = { name: 'Full body A', slots: [c('quads'), c('chest'), c('back'), c('hamstrings'), i('shoulders'), i('biceps'), i('core')] };
const FULL_B: Omit<DayTemplate, 'key'> = { name: 'Full body B', slots: [c('glutes'), c('back'), c('shoulders'), c('quads'), i('triceps'), i('calves'), i('core')] };
const FULL_C: Omit<DayTemplate, 'key'> = { name: 'Full body C', slots: [c('quads'), c('chest'), c('back'), i('hamstrings'), i('shoulders'), i('biceps'), i('triceps')] };
const PUSH: Omit<DayTemplate, 'key'> = { name: 'Push (empurrar)', slots: [c('chest'), c('shoulders'), c('chest'), i('shoulders'), i('triceps'), i('triceps')] };
const PULL: Omit<DayTemplate, 'key'> = { name: 'Pull (puxar)', slots: [c('back'), c('back'), i('shoulders'), i('back'), i('biceps'), i('biceps'), i('forearms')] };
const LEGS: Omit<DayTemplate, 'key'> = { name: 'Pernas', slots: [c('quads'), c('hamstrings'), c('glutes'), i('quads'), i('hamstrings'), i('calves'), i('core')] };
const UPPER: Omit<DayTemplate, 'key'> = { name: 'Superior', slots: [c('chest'), c('back'), c('shoulders'), c('back'), i('chest'), i('biceps'), i('triceps')] };
const LOWER: Omit<DayTemplate, 'key'> = { name: 'Inferior', slots: [c('quads'), c('hamstrings'), c('glutes'), i('quads'), i('hamstrings'), i('calves'), i('core')] };

const KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

function withKeys(days: Array<Omit<DayTemplate, 'key'>>, suffixes?: string[]): DayTemplate[] {
  return days.map((d, idx) => ({ key: KEYS[idx] ?? String(idx + 1), name: suffixes?.[idx] ? `${d.name} ${suffixes[idx]}` : d.name, slots: d.slots }));
}

function chooseTemplate(interview: Interview): { split: string; days: DayTemplate[] } {
  switch (interview.daysPerWeek) {
    case 2: return { split: 'Full body 2x', days: withKeys([FULL_A, FULL_B]) };
    case 3:
      return interview.experience === 'advanced'
        ? { split: 'Push/Pull/Legs', days: withKeys([PUSH, PULL, LEGS]) }
        : { split: 'Full body A/B/C', days: withKeys([FULL_A, FULL_B, FULL_C]) };
    case 4: return { split: 'Upper/Lower', days: withKeys([UPPER, LOWER, UPPER, LOWER], ['A', 'A', 'B', 'B']) };
    case 5: return { split: 'PPL + Upper/Lower', days: withKeys([PUSH, PULL, LEGS, UPPER, LOWER]) };
    default: return { split: 'PPL 2x', days: withKeys([PUSH, PULL, LEGS, PUSH, PULL, LEGS], ['A', 'A', 'A', 'B', 'B', 'B']) };
  }
}

interface RepScheme { repMin: number; repMax: number; restSeconds: number }

export function repSchemeFor(goal: Goal, exercise: Exercise): RepScheme {
  if (TIMED_EXERCISES.has(exercise.id)) return { repMin: 20, repMax: 45, restSeconds: 60 };
  const compound = exercise.kind === 'compound';
  let scheme: RepScheme;
  switch (goal) {
    case 'strength': scheme = compound ? { repMin: 3, repMax: 6, restSeconds: 180 } : { repMin: 8, repMax: 12, restSeconds: 90 }; break;
    case 'hypertrophy': scheme = compound ? { repMin: 6, repMax: 12, restSeconds: 120 } : { repMin: 10, repMax: 15, restSeconds: 75 }; break;
    case 'fat_loss':
    case 'recomposition': scheme = compound ? { repMin: 8, repMax: 15, restSeconds: 90 } : { repMin: 12, repMax: 15, restSeconds: 60 }; break;
    default: scheme = compound ? { repMin: 8, repMax: 12, restSeconds: 90 } : { repMin: 10, repMax: 15, restSeconds: 60 };
  }
  if (exercise.loadStepKg === 0) {
    // bodyweight: progress by reps, so use wider/higher ranges
    scheme = compound
      ? { ...scheme, repMin: Math.max(scheme.repMin, 6), repMax: Math.max(scheme.repMax, 12) }
      : { ...scheme, repMin: Math.max(scheme.repMin, 10), repMax: Math.max(scheme.repMax, 20) };
  }
  return scheme;
}

const MAX_SETS_PER_EXERCISE: Record<Interview['experience'], number> = { beginner: 4, intermediate: 4, advanced: 5 };

export interface PlanBuildInfo {
  injuredRegions: JointRegion[];
  excludedByInjury: string[];
  skippedSlots: string[];
  preferredUsed: string[];
}

function pickExercise(
  slot: Slot, interview: Interview, injured: JointRegion[], usedInDay: Set<string>, usedInWeek: Map<string, number>,
  previousIds: Set<string>, info: PlanBuildInfo,
): Exercise | null {
  const base = EXERCISES.filter((e) => e.primary === slot.muscle && isEquipmentCompatible(e, interview.equipment) && !isAvoided(e, interview) && !usedInDay.has(e.id)
    && (!ON_REQUEST_ONLY.has(e.id) || isPreferred(e, interview)));
  const safe = base.filter((e) => !e.stresses.some((s) => injured.includes(s)));
  for (const e of base) if (!safe.includes(e) && !info.excludedByInjury.includes(e.name)) info.excludedByInjury.push(e.name);
  if (safe.length === 0) return null;
  const ranked = safe
    .map((e, idx) => ({
      e, idx,
      preferred: isPreferred(e, interview) ? 0 : 1,
      weekUse: usedInWeek.get(e.id) ?? 0,
      previous: previousIds.has(e.id) ? 1 : 0,
      kind: e.kind === slot.kind ? 0 : 1,
    }))
    .sort((a, b) => a.preferred - b.preferred || a.weekUse - b.weekUse || a.previous - b.previous || a.kind - b.kind || a.idx - b.idx);
  return ranked[0]?.e ?? null;
}

function deloadSets(sets: number): number {
  return Math.max(1, Math.round(sets * 0.6));
}

/** fits the day into the session time budget by trimming sets, then dropping trailing slots */
function fitToTime(exercises: PlanExercise[], sessionMinutes: number): PlanExercise[] {
  const list = exercises.map((e) => ({ ...e }));
  const budgetSets = Math.max(1, Math.floor(sessionMinutes / MINUTES_PER_SET));
  const total = (): number => list.reduce((s, e) => s + e.sets, 0);
  while (total() > budgetSets) {
    // reduce the exercise with the most sets (latest first, usually isolations) down to 2
    let target = -1;
    for (let k = list.length - 1; k >= 0; k--) {
      const e = list[k];
      if (e && e.sets > 2 && (target < 0 || e.sets > (list[target]?.sets ?? 0))) target = k;
    }
    if (target >= 0) {
      const t = list[target];
      if (t) t.sets -= 1;
      continue;
    }
    if (list.length > 1) { list.pop(); continue; }
    const only = list[0];
    if (only) only.sets = Math.max(1, Math.min(only.sets, budgetSets));
    break;
  }
  return list;
}

export function estimateDayMinutes(day: PlanDay): number {
  return day.exercises.reduce((s, e) => s + e.sets, 0) * MINUTES_PER_SET;
}

export function planExerciseFrom(e: Exercise, sets: number, goal: Goal, deload: boolean): PlanExercise {
  const scheme = repSchemeFor(goal, e);
  const notes: string[] = [];
  if (TIMED_EXERCISES.has(e.id)) notes.push('Repetições contadas em segundos.');
  if (deload) notes.push('Deload: use ~10% menos carga e pare longe da falha (RPE ≤ 7).');
  const pe: PlanExercise = { exerciseId: e.id, name: e.name, sets, repMin: scheme.repMin, repMax: scheme.repMax, restSeconds: scheme.restSeconds };
  if (notes.length) pe.notes = notes.join(' ');
  return pe;
}

const GOAL_LABELS: Record<Goal, string> = {
  hypertrophy: 'hipertrofia', fat_loss: 'perda de gordura', recomposition: 'recomposição corporal', strength: 'força', health: 'saúde',
};
const EXPERIENCE_LABELS: Record<Interview['experience'], string> = { beginner: 'iniciante', intermediate: 'intermediário', advanced: 'avançado' };
const EQUIPMENT_LABELS: Record<Interview['equipment'], string> = { full_gym: 'na academia completa', home_dumbbells: 'em casa com halteres', bodyweight: 'só com peso corporal' };

export function generateTrainingPlan(interview: Interview, options: { deload?: boolean; previous?: TrainingPlanContent } = {}): GeneratedPlanDraft {
  const deload = options.deload ?? false;
  const template = chooseTemplate(interview);
  const injured = jointRegionsFromText(interview.injuries);
  const info: PlanBuildInfo = { injuredRegions: injured, excludedByInjury: [], skippedSlots: [], preferredUsed: [] };
  const previousIds = new Set(options.previous?.days.flatMap((d) => d.exercises.map((e) => e.exerciseId)) ?? []);

  // weekly slot count per muscle → sets per slot
  const slotCount = new Map<MuscleGroup, number>();
  for (const d of template.days) for (const s of d.slots) slotCount.set(s.muscle, (slotCount.get(s.muscle) ?? 0) + 1);
  const maxSets = MAX_SETS_PER_EXERCISE[interview.experience];
  const setsPerSlot = (m: MuscleGroup): number => {
    const target = weeklyTargetSets(m, interview.experience);
    return Math.min(maxSets, Math.max(2, Math.round(target / (slotCount.get(m) ?? 1))));
  };

  const usedInWeek = new Map<string, number>();
  const days: PlanDay[] = [];
  for (const dayT of template.days) {
    const usedInDay = new Set<string>();
    let exercises: PlanExercise[] = [];
    for (const slot of dayT.slots) {
      const e = pickExercise(slot, interview, injured, usedInDay, usedInWeek, previousIds, info);
      if (!e) {
        const label = MUSCLE_LABELS[slot.muscle];
        if (!info.skippedSlots.includes(label)) info.skippedSlots.push(label);
        continue;
      }
      usedInDay.add(e.id);
      usedInWeek.set(e.id, (usedInWeek.get(e.id) ?? 0) + 1);
      if (isPreferred(e, interview) && !info.preferredUsed.includes(e.name)) info.preferredUsed.push(e.name);
      exercises.push(planExerciseFrom(e, setsPerSlot(slot.muscle), interview.goal, false));
    }
    if (exercises.length === 0) {
      // extreme constraints: fall back to an exercise with no joint stress
      const fallback = EXERCISES.find((e) => e.stresses.length === 0 && isEquipmentCompatible(e, interview.equipment) && !isAvoided(e, interview))
        ?? EXERCISES.find((e) => e.id === 'plank');
      if (fallback) exercises.push(planExerciseFrom(fallback, 3, interview.goal, false));
    }
    exercises = fitToTime(exercises, interview.sessionMinutes);
    if (deload) exercises = exercises.map((e) => ({ ...planExerciseFrom(findExercise(e.exerciseId) ?? EXERCISES[0]!, deloadSets(e.sets), interview.goal, true) }));
    const focus = [...new Set(exercises.map((e) => findExercise(e.exerciseId)?.primary).filter((m): m is MuscleGroup => !!m))];
    days.push({ key: dayT.key, name: dayT.name, focus, exercises });
  }

  const content: TrainingPlanContent = {
    name: `${deload ? 'Deload — ' : ''}${template.split} · ${GOAL_LABELS[interview.goal]}`,
    split: template.split,
    weeks: deload ? 1 : BLOCK_WEEKS,
    days,
    deload,
  };
  return { content, rationale: buildRationale(interview, content, info, !!options.previous) };
}

function buildRationale(interview: Interview, content: TrainingPlanContent, info: PlanBuildInfo, isNewBlock: boolean): string {
  const lines: string[] = [];
  lines.push(
    `Divisão ${content.split} para ${interview.daysPerWeek} dias/semana, nível ${EXPERIENCE_LABELS[interview.experience]}, objetivo ${GOAL_LABELS[interview.goal]}, treinando ${EQUIPMENT_LABELS[interview.equipment]}.`,
  );
  const weeklyBase = weeklyTargetSets('chest', interview.experience);
  lines.push(`Volume-alvo de ~${weeklyBase} séries semanais por grupo grande (menos para braços, core e panturrilhas), ajustado para caber em ${interview.sessionMinutes} min por sessão (~${MINUTES_PER_SET} min por série com descanso).`);
  const repText: Record<Goal, string> = {
    strength: 'compostos em 3–6 reps com descanso longo',
    hypertrophy: 'compostos em 6–12 reps e isolados em 10–15',
    fat_loss: 'faixas de 8–15 reps com descansos curtos',
    recomposition: 'faixas de 8–15 reps com descansos curtos',
    health: 'faixas moderadas de 8–15 reps',
  };
  lines.push(`Faixas de repetição: ${repText[interview.goal]}. Progressão dupla: ao atingir o topo da faixa em todas as séries com RPE ≤ 8, aumente a carga.`);
  if (info.preferredUsed.length) lines.push(`Incluí seus exercícios preferidos: ${info.preferredUsed.join(', ')}.`);
  if (interview.avoidedExercises.length) lines.push(`Exercícios evitados a seu pedido ficaram de fora (${interview.avoidedExercises.join(', ')}).`);
  if (info.injuredRegions.length) {
    const regions = info.injuredRegions.map((r) => JOINT_LABELS[r]).join(', ');
    const excluded = info.excludedByInjury.slice(0, 6).join(', ');
    lines.push(`Pelo relato de lesão/dor (${regions}), evitei exercícios que sobrecarregam essa região${excluded ? ` (ex.: ${excluded})` : ''}. Isso não substitui avaliação de um profissional de saúde.`);
  }
  if (info.skippedSlots.length) lines.push(`Sem opção segura disponível para: ${info.skippedSlots.join(', ')} — esses grupos ficaram sem exercício direto.`);
  if (!interview.hasMedicalClearance) lines.push('Você indicou não ter liberação médica: comece leve e procure avaliação antes de aumentar a intensidade.');
  if (content.deload) lines.push('Semana de deload: ~40% menos séries e ~10% menos carga para recuperar.');
  if (isNewBlock) lines.push('Novo bloco: priorizei variações diferentes do plano anterior para renovar o estímulo.');
  return lines.join(' ');
}

/* ------------------------- proposals → plan -------------------------- */

export function applyProposalToPlan(plan: TrainingPlanContent, payload: ProposalPayload, interview: Interview): TrainingPlanContent {
  const copy: TrainingPlanContent = structuredClone(plan);
  switch (payload.type) {
    case 'swap_exercise': {
      const to = findExercise(payload.toExerciseId);
      if (!to) return copy;
      const allDays = payload.dayKey === '*' || payload.dayKey.toLowerCase() === 'all';
      for (const day of copy.days) {
        if (!allDays && day.key !== payload.dayKey) continue;
        day.exercises = day.exercises.map((e) => {
          if (e.exerciseId !== payload.fromExerciseId) return e;
          const scheme = repSchemeFor(interview.goal, to);
          const swapped: PlanExercise = { exerciseId: to.id, name: to.name, sets: e.sets, repMin: scheme.repMin, repMax: scheme.repMax, restSeconds: scheme.restSeconds };
          if (e.notes) swapped.notes = e.notes;
          return swapped;
        });
        day.focus = [...new Set(day.exercises.map((e) => findExercise(e.exerciseId)?.primary).filter((m): m is MuscleGroup => !!m))];
      }
      return copy;
    }
    case 'add_exercise': {
      const added = findExercise(payload.exerciseId);
      const day = copy.days.find((d) => d.key === payload.dayKey);
      if (!added || !day || day.exercises.some((e) => e.exerciseId === added.id)) return copy;
      day.exercises.push(planExerciseFrom(added, payload.sets, interview.goal, copy.deload));
      if (!day.focus.includes(added.primary)) day.focus.push(added.primary);
      return copy;
    }
    case 'adjust_volume': {
      for (const day of copy.days) {
        if (day.key !== payload.dayKey) continue;
        for (const e of day.exercises) if (e.exerciseId === payload.exerciseId) e.sets = payload.sets;
      }
      return copy;
    }
    case 'deload': {
      if (copy.deload) return copy;
      copy.deload = true;
      copy.weeks = 1;
      copy.name = `Deload — ${copy.name}`;
      for (const day of copy.days) {
        day.exercises = day.exercises.map((e) => ({
          ...e,
          sets: deloadSets(e.sets),
          notes: [e.notes, 'Deload: use ~10% menos carga e pare longe da falha (RPE ≤ 7).'].filter(Boolean).join(' '),
        }));
      }
      return copy;
    }
    case 'new_block':
      return generateTrainingPlan(interview, { previous: plan }).content;
    case 'reduce_days':
      return generateTrainingPlan({ ...interview, daysPerWeek: payload.daysPerWeek }).content;
    case 'nutrition_target':
    case 'log_activity':
    case 'today_workout':
    case 'none':
    default:
      return copy;
  }
}
