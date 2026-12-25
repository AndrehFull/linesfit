import type { ActivityLevel, Goal, Interview, Meal, NutritionTargets, ProgressEntry } from '@linesfit/contracts';
import { DAY_MS, clamp, mean, round } from './util.js';

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, high: 1.725, very_high: 1.9 };
export const GOAL_ENERGY_FACTOR: Record<Goal, number> = { hypertrophy: 1.1, fat_loss: 0.8, recomposition: 0.97, strength: 1.05, health: 1 };
export const PROTEIN_G_PER_KG: Record<Goal, number> = { fat_loss: 2.2, recomposition: 2.0, hypertrophy: 1.8, strength: 1.8, health: 1.6 };
export const FAT_G_PER_KG = 0.8;
export const KCAL_PER_KG_BODY = 7700;

const GOAL_TEXT: Record<Goal, string> = {
  hypertrophy: 'superávit de ~10% para hipertrofia',
  fat_loss: 'déficit de ~20% para perda de gordura',
  recomposition: 'leve déficit (~3%) para recomposição',
  strength: 'superávit de ~5% para força',
  health: 'manutenção para saúde',
};

export function mifflinStJeor(interview: Pick<Interview, 'sex' | 'birthYear' | 'heightCm'>, weightKg: number, now: Date): number {
  const age = now.getUTCFullYear() - interview.birthYear;
  return 10 * weightKg + 6.25 * interview.heightCm - 5 * age + (interview.sex === 'male' ? 5 : -161);
}

interface AdaptiveEstimate { tdee: number; days: number; avgIntake: number; deltaKg: number; coverage: number }

/** adaptive TDEE = mean intake − (Δweight × 7700 / days), from the last 28 days; null when data is insufficient */
export function estimateAdaptiveTdee(progress: ProgressEntry[], meals: Meal[], now: Date): AdaptiveEstimate | null {
  const nowMs = now.getTime();
  const windowStart = nowMs - 28 * DAY_MS;
  const weights = progress
    .filter((p): p is ProgressEntry & { weightKg: number } => typeof p.weightKg === 'number')
    .map((p) => ({ t: new Date(p.recordedAt).getTime(), kg: p.weightKg }))
    .filter((p) => p.t >= windowStart && p.t <= nowMs)
    .sort((a, b) => a.t - b.t);
  if (weights.length < 4) return null;
  const first = weights[0];
  const last = weights[weights.length - 1];
  if (!first || !last) return null;
  const spanDays = (last.t - first.t) / DAY_MS;
  if (spanDays < 14) return null;

  // daily intake within the weigh-in span (UTC day buckets are fine for averages)
  const perDay = new Map<number, number>();
  for (const m of meals) {
    const t = new Date(m.eatenAt).getTime();
    if (t < first.t - DAY_MS || t > nowMs) continue;
    const d = Math.floor(t / DAY_MS);
    perDay.set(d, (perDay.get(d) ?? 0) + m.energyKcal);
  }
  const loggedDays = [...perDay.values()].filter((k) => k >= 800);
  const totalDays = Math.max(1, Math.round(spanDays) + 1);
  const coverage = loggedDays.length / totalDays;
  if (coverage < 0.8 || loggedDays.length < 12) return null;
  const avgIntake = mean(loggedDays) ?? 0;

  // least-squares slope (kg/day) — more robust than first/last difference
  const xs = weights.map((w) => (w.t - first.t) / DAY_MS);
  const ys = weights.map((w) => w.kg);
  const mx = mean(xs) ?? 0;
  const my = mean(ys) ?? 0;
  let num = 0;
  let den = 0;
  xs.forEach((x, k) => { num += (x - mx) * ((ys[k] ?? 0) - my); den += (x - mx) ** 2; });
  const slope = den > 0 ? num / den : 0;
  const deltaKg = slope * spanDays;
  const tdee = avgIntake - slope * KCAL_PER_KG_BODY;
  return { tdee, days: Math.round(spanDays), avgIntake, deltaKg, coverage };
}

/** Piso de segurança de energia: max(TMB, 1500 kcal H / 1200 kcal M). Vale também para metas vindas de propostas. */
export function energyFloorKcal(interview: Pick<Interview, 'sex' | 'birthYear' | 'heightCm'>, weightKg: number, now: Date): number {
  return Math.max(Math.round(mifflinStJeor(interview, weightKg, now)), interview.sex === 'male' ? 1500 : 1200);
}

export function computeNutritionTargets(interview: Interview, input?: { progress: ProgressEntry[]; meals: Meal[]; now: Date }): NutritionTargets {
  const now = input?.now ?? new Date();
  const latestWeight = input?.progress
    .filter((p): p is ProgressEntry & { weightKg: number } => typeof p.weightKg === 'number')
    .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())[0]?.weightKg;
  const weightKg = latestWeight ?? interview.weightKg;

  const bmr = mifflinStJeor(interview, weightKg, now);
  const formulaTdee = bmr * ACTIVITY_FACTORS[interview.activityLevel];
  let tdee = formulaTdee;
  let method: NutritionTargets['method'] = 'formula';
  const explanation: string[] = [];

  const adaptive = input ? estimateAdaptiveTdee(input.progress, input.meals, now) : null;
  if (adaptive) {
    method = 'adaptive';
    const clamped = clamp(adaptive.tdee, formulaTdee * 0.75, formulaTdee * 1.25);
    tdee = clamped;
    explanation.push(
      `Gasto estimado pelos seus dados: média de ${Math.round(adaptive.avgIntake)} kcal/dia registradas e variação de ${adaptive.deltaKg >= 0 ? '+' : ''}${round(adaptive.deltaKg, 1).toString().replace('.', ',')} kg em ${adaptive.days} dias → ~${Math.round(clamped)} kcal/dia.`,
    );
    if (clamped !== adaptive.tdee) explanation.push('O valor foi limitado a ±25% da fórmula por segurança (registros podem estar incompletos).');
  } else {
    explanation.push(`Gasto estimado pela fórmula de Mifflin-St Jeor (${Math.round(bmr)} kcal em repouso) × fator de atividade ${String(ACTIVITY_FACTORS[interview.activityLevel]).replace('.', ',')} → ~${Math.round(formulaTdee)} kcal/dia.`);
  }

  const floor = energyFloorKcal(interview, weightKg, now);
  let energy = Math.round(tdee * GOAL_ENERGY_FACTOR[interview.goal]);
  explanation.push(`Meta com ${GOAL_TEXT[interview.goal]}.`);
  if (energy < floor) {
    energy = floor;
    explanation.push(`Ajustei para não ficar abaixo de ${floor} kcal, um piso de segurança.`);
  }

  const protein = Math.round(PROTEIN_G_PER_KG[interview.goal] * weightKg);
  let fat = Math.round(FAT_G_PER_KG * weightKg);
  let carbs = Math.round((energy - protein * 4 - fat * 9) / 4);
  if (carbs < 50) {
    fat = Math.round(0.6 * weightKg);
    carbs = Math.max(0, Math.round((energy - protein * 4 - fat * 9) / 4));
  }
  explanation.push(
    `Proteína ${PROTEIN_G_PER_KG[interview.goal].toString().replace('.', ',')} g/kg (${protein} g), gordura ~${round(fat / weightKg, 1).toString().replace('.', ',')} g/kg (${fat} g) e o restante em carboidratos (${carbs} g), considerando ${round(weightKg, 1).toString().replace('.', ',')} kg.`,
  );
  explanation.push('São estimativas: reavaliamos conforme sua tendência de peso.');

  return { energyKcal: energy, proteinGrams: protein, carbohydrateGrams: carbs, fatGrams: fat, tdeeKcal: Math.round(tdee), method, explanation: explanation.join(' ') };
}
