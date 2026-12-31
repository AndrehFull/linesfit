import type { Equipment, Exercise, Interview, PlanDay, PlanExercise, ProposalPayload } from '@linesfit/contracts';
import { EXERCISES, ON_REQUEST_ONLY, findExercise, isAvoided, isPreferred } from './catalog.js';
import { planExerciseFrom } from './plan.js';
import { jointRegionsFromText } from './util.js';

export type HomeEquipment = Exclude<Equipment, 'full_gym'>;
export const HOME_LABEL: Record<HomeEquipment, string> = { home_dumbbells: 'em casa com halteres', bodyweight: 'em casa, só com o corpo' };

/** em casa sem barra fixa: o que é "peso corporal" mas não serve a quem tem halteres pede barra */
export function worksAtHome(e: Exercise, at: HomeEquipment): boolean {
  return e.equipment.includes(at) && (e.equipment.includes('home_dumbbells') || e.id === 'backpack-curl');
}

/** O mesmo dia do plano com exercícios que dão para fazer em casa: músculo a músculo, sem o que ele evita ou o que carrega lesão. */
export function homeVersion(day: PlanDay, at: HomeEquipment, interview: Interview): PlanDay {
  const injured = jointRegionsFromText(interview.injuries);
  const ok = (e: Exercise): boolean => worksAtHome(e, at) && !isAvoided(e, interview) && !e.stresses.some((s) => injured.includes(s));
  const used = new Set<string>();
  const exercises: PlanExercise[] = [];
  const add = (e: Exercise, sets: number): void => { used.add(e.id); exercises.push(planExerciseFrom(e, sets, interview.goal, false)); };
  // os que já dão para fazer em casa ficam como estão, e não podem ser usados como substitutos de outro
  for (const pe of day.exercises) { const e = findExercise(pe.exerciseId); if (e && ok(e)) used.add(e.id); }
  for (const pe of day.exercises) {
    const original = findExercise(pe.exerciseId);
    if (!original) continue;
    if (used.has(original.id)) { exercises.push(pe); continue; }
    const pick = EXERCISES.filter((e) => e.primary === original.primary && !used.has(e.id) && !ON_REQUEST_ONLY.has(e.id) && ok(e))
      .map((e, idx) => ({ e, rank: (isPreferred(e, interview) ? 0 : 1000) + (e.kind === original.kind ? 0 : 500) + idx }))
      .sort((a, b) => a.rank - b.rank)[0];
    if (pick) add(pick.e, pe.sets);
  }
  if (!exercises.length) add(findExercise('dead-bug')!, 3);
  return { ...day, name: `${day.name} em casa`, focus: [...new Set(exercises.map((e) => findExercise(e.exerciseId)!.primary))], exercises };
}

type TodayWorkout = Extract<ProposalPayload, { type: 'today_workout' }>;

/** Treino avulso proposto pelo coach → dia pronto para iniciar. */
export function todayWorkoutDay(payload: TodayWorkout, interview: Interview): PlanDay {
  const exercises = payload.exercises.flatMap((x) => { const e = findExercise(x.exerciseId); return e ? [planExerciseFrom(e, x.sets, interview.goal, false)] : []; });
  return { key: payload.dayKey ?? '★', name: payload.name, focus: [...new Set(exercises.map((e) => findExercise(e.exerciseId)!.primary))], exercises };
}
