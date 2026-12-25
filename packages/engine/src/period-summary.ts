import type { Activity, CheckIn, Meal, ProgressEntry, Workout } from '@linesfit/contracts';
import type { PeriodSummary } from './types.js';
import { estimateOneRepMax } from './metrics.js';
import { completedWorkouts, localDate } from './util.js';

export interface PeriodSummaryInput {
  timezone: string;
  bucket: 'week' | 'month';
  workouts: Workout[];
  progress: ProgressEntry[];
  checkIns: CheckIn[];
  meals: Meal[];
  activities?: Activity[];
}

const TOP_LIFTS = 5;
const avg = (xs: number[], digits = 1): number | null => {
  if (xs.length === 0) return null;
  const f = 10 ** digits;
  return Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * f) / f;
};

/** segunda-feira da semana (YYYY-MM-DD) ou mês (YYYY-MM) de uma data local */
function bucketOf(date: string, bucket: 'week' | 'month'): string {
  if (bucket === 'month') return date.slice(0, 7);
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/**
 * Resumo por semana/mês calculado direto dos registros (nada é gravado): corrigir um treino antigo corrige o resumo.
 * Mais recentes primeiro; períodos sem nenhum registro não aparecem.
 */
export function summarizePeriods(input: PeriodSummaryInput): PeriodSummary[] {
  const group = <T>(items: T[], date: (item: T) => string): Map<string, T[]> => {
    const map = new Map<string, T[]>();
    for (const item of items) {
      const key = bucketOf(date(item), input.bucket);
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  };
  const local = (iso: string): string => localDate(iso, input.timezone);
  const workouts = group(completedWorkouts(input.workouts), (w) => local(w.completedAt ?? w.startedAt));
  const progress = group(input.progress, (p) => local(p.recordedAt));
  const checkIns = group(input.checkIns, (c) => c.date);
  const activities = group(input.activities ?? [], (a) => a.date);
  const meals = group(input.meals, (m) => local(m.eatenAt));

  const keys = [...new Set([...workouts.keys(), ...progress.keys(), ...checkIns.keys(), ...meals.keys(), ...activities.keys()])].sort().reverse();
  return keys.map((period) => {
    const ws = workouts.get(period) ?? [];
    const lifts = new Map<string, { sessions: number; best: number }>();
    for (const w of ws) {
      const inSession = new Map<string, number>();
      for (const s of w.sets) {
        if (s.loadKg === null || s.repetitions === null || s.repetitions <= 0 || s.loadKg <= 0) continue;
        const name = s.exerciseName || s.exerciseId;
        inSession.set(name, Math.max(inSession.get(name) ?? 0, estimateOneRepMax(s.loadKg, s.repetitions)));
      }
      for (const [name, best] of inSession) {
        const cur = lifts.get(name) ?? { sessions: 0, best: 0 };
        lifts.set(name, { sessions: cur.sessions + 1, best: Math.max(cur.best, best) });
      }
    }
    const dayTotals = new Map<string, { kcal: number; protein: number }>();
    for (const m of meals.get(period) ?? []) {
      const day = local(m.eatenAt);
      const cur = dayTotals.get(day) ?? { kcal: 0, protein: 0 };
      dayTotals.set(day, { kcal: cur.kcal + m.energyKcal, protein: cur.protein + m.proteinGrams });
    }
    const cs = checkIns.get(period) ?? [];
    const painDays: Record<string, number> = {};
    for (const c of cs) for (const p of c.painLocations) painDays[p] = (painDays[p] ?? 0) + 1;
    return {
      period,
      workouts: ws.length,
      sets: ws.reduce((n, w) => n + w.sets.length, 0),
      bestE1rmKg: Object.fromEntries([...lifts].sort((a, b) => b[1].sessions - a[1].sessions || b[1].best - a[1].best)
        .slice(0, TOP_LIFTS).map(([name, l]) => [name, Math.round(l.best * 10) / 10])),
      avgWeightKg: avg((progress.get(period) ?? []).map((p) => p.weightKg).filter((x): x is number => x !== null)),
      daysWithMeals: dayTotals.size,
      avgKcal: avg([...dayTotals.values()].map((d) => d.kcal), 0),
      avgProteinG: avg([...dayTotals.values()].map((d) => d.protein), 0),
      avgSleep: avg(cs.map((c) => c.sleepQuality)),
      avgEnergy: avg(cs.map((c) => c.energy)),
      painDays,
      cardioMinutes: (activities.get(period) ?? []).reduce((n, a) => n + a.minutes, 0),
      cardioKm: Math.round((activities.get(period) ?? []).reduce((n, a) => n + (a.distanceKm ?? 0), 0) * 10) / 10,
    };
  });
}
