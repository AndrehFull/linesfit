import type { Activity, ActivityIntensity, ActivityKind, CardioSuggestion, CheckIn, Goal, Interview, NutritionTargets, PlanDay } from '@linesfit/contracts';
import { clamp, dayNumber } from './util.js';

/** MET por intensidade (leve, moderada, forte). Esteira leve = caminhada. */
const MET: Record<ActivityKind, [number, number, number]> = {
  run: [7, 9.5, 11.5], treadmill: [3.5, 7, 10], walk: [3, 3.8, 5], bike: [4.5, 7, 9.5],
  elliptical: [4.5, 5.5, 7.5], swim: [5, 7, 9], sport: [5, 7, 9], other: [3.5, 5, 7],
};
const LEVEL: Record<ActivityIntensity, 0 | 1 | 2> = { light: 0, moderate: 1, hard: 2 };
const ON_FOOT: ReadonlySet<ActivityKind> = new Set(['run', 'treadmill', 'walk']);
const LEG_KINDS: ReadonlySet<ActivityKind> = new Set(['run', 'treadmill', 'bike', 'sport']);
const LEGS = new Set(['quads', 'hamstrings', 'glutes', 'calves']);

/** Gasto a mais que ficar parado (o repouso já está na meta do dia). */
export function activityEnergyKcal(a: { kind: ActivityKind; minutes: number; distanceKm?: number | null | undefined; intensity: ActivityIntensity }, weightKg: number): number {
  if (a.distanceKm && ON_FOOT.has(a.kind)) {
    const running = a.distanceKm / (a.minutes / 60) >= 7.5;
    return Math.round((running ? 0.95 : 0.55) * weightKg * a.distanceKm);
  }
  return Math.round(((MET[a.kind][LEVEL[a.intensity]] - 1) * weightKg * a.minutes) / 60);
}

/** só parte volta para o prato: a estimativa costuma errar para cima */
const EAT_BACK = 0.5;
const MIN_EXTRA_KCAL = 100;
export const MAX_ACTIVITY_BONUS_KCAL = 400;

/**
 * Calorias a mais para comer num dia. Conta só o que passa da rotina: os últimos 7 dias contra a média semanal
 * das 4 semanas anteriores. Quem corre todo sábado já tem isso no gasto médio e não soma de novo.
 */
export function activityBonusKcal(activities: Activity[], date: string): number {
  const day = dayNumber(date);
  let today = 0;
  let week = 0;
  let before = 0;
  for (const a of activities) {
    const age = day - dayNumber(a.date);
    if (age === 0) today += a.energyKcal;
    if (age >= 0 && age < 7) week += a.energyKcal;
    if (age >= 7 && age < 35) before += a.energyKcal;
  }
  const extra = Math.min(today, Math.max(0, week - before / 4));
  if (extra < MIN_EXTRA_KCAL) return 0;
  return Math.min(MAX_ACTIVITY_BONUS_KCAL, Math.round((extra * EAT_BACK) / 10) * 10);
}

export function withActivityBonus(targets: NutritionTargets, bonusKcal: number): NutritionTargets {
  if (bonusKcal <= 0) return targets;
  return { ...targets, energyKcal: targets.energyKcal + bonusKcal, carbohydrateGrams: targets.carbohydrateGrams + Math.round(bonusKcal / 4) };
}

const isLegDay = (day: Pick<PlanDay, 'focus'>) => day.focus.some((m) => LEGS.has(m));

/** Aviso quando as pernas já vêm cansadas de ontem ou de hoje. */
export function activityNote(day: Pick<PlanDay, 'focus'>, activities: Activity[], date: string): string | null {
  if (!isLegDay(day)) return null;
  const tired = activities.find((a) => {
    const age = dayNumber(date) - dayNumber(a.date);
    return (age === 0 || age === 1) && LEG_KINDS.has(a.kind) && (a.minutes >= 60 || (a.intensity === 'hard' && a.minutes >= 20));
  });
  if (!tired) return null;
  return `Seu cardio de ${tired.date === date ? 'hoje' : 'ontem'} foi puxado e o treino é de perna: comece mais leve e, se as pernas pesarem, tire 1 série de cada exercício ou deixe para amanhã.`;
}

const PLAN: Record<Goal, { minutes: number; weekly: number; why: string }> = {
  fat_loss: { minutes: 20, weekly: 120, why: 'Ajuda no gasto da semana sem cortar mais comida.' },
  health: { minutes: 20, weekly: 120, why: 'Cuida do fôlego e do coração.' },
  recomposition: { minutes: 15, weekly: 75, why: 'Melhora o fôlego sem atrapalhar a força.' },
  hypertrophy: { minutes: 10, weekly: 45, why: 'Mantém o fôlego sem atrapalhar o ganho de massa.' },
  strength: { minutes: 10, weekly: 45, why: 'Mantém o fôlego sem atrapalhar a força.' },
};
const LOWER_PAIN = new Set(['knee', 'hip', 'ankle', 'lower_back']);
const LOWER_INJURY = /joelho|tornozelo|quadril|lombar|canela|panturrilha/i;
export const MAX_CARDIO_MINUTES = 30;

export interface CardioInput {
  interview: Interview;
  day: Pick<PlanDay, 'focus'>;
  date: string;
  checkIn: CheckIn | null;
  activities: Activity[];
  /** kcal acima da meta hoje ou na média dos últimos dias registrados (0 quando dentro) */
  overTargetKcal: number;
  weightKg: number;
}

/**
 * Cardio curto depois dos pesos. O tamanho vem do objetivo, do treino do dia e do que já foi feito na semana;
 * comer acima da meta soma só 10 min, sempre opcional: é ajuste da semana, não compensação do prato.
 */
export function suggestCardio(i: CardioInput): CardioSuggestion | null {
  const age = (d: string) => dayNumber(i.date) - dayNumber(d);
  if (i.activities.some((a) => a.date === i.date)) return null;
  if (!i.interview.hasMedicalClearance) return null;
  if (i.checkIn?.painLocations.some((p) => LOWER_PAIN.has(p))) return null;
  if (i.checkIn && i.checkIn.sleepQuality <= 2 && i.checkIn.energy <= 2) return null;

  const plan = PLAN[i.interview.goal];
  const done = i.activities.filter((a) => age(a.date) >= 0 && age(a.date) < 7).reduce((s, a) => s + a.minutes, 0);
  const legs = isLegDay(i.day);
  const bmi = i.weightKg / (i.interview.heightCm / 100) ** 2;
  const over = i.overTargetKcal >= 200 && bmi >= 20;
  if (!over && (done >= plan.weekly || (legs && plan.minutes <= 10))) return null;

  const base = done >= plan.weekly || (legs && plan.minutes <= 10) ? 0 : Math.min(plan.minutes, plan.weekly - done);
  const minutes = clamp(Math.round((base + (over ? 10 : 0)) / 5) * 5, 10, legs ? 15 : MAX_CARDIO_MINUTES);
  const gentle = legs || LOWER_INJURY.test(i.interview.injuries) || i.interview.experience === 'beginner';
  const why = legs ? 'Hoje é perna: caminhada leve, só para soltar.'
    : over ? 'Você comeu um pouco acima da meta. Uns minutos a mais equilibram a semana; é opcional.' : plan.why;
  return { kind: i.interview.equipment === 'full_gym' ? 'treadmill' : 'walk', when: 'after', minutes, intensity: gentle ? 'light' : 'moderate', reason: why };
}
