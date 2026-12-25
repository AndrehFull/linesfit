import type { CardioSuggestion } from '@linesfit/contracts';
import { localDate, suggestCardio, type HistoryInput } from '@linesfit/engine';
import { nextPlanDay } from '../domain/rotation.js';

/** Cardio de hoje, a partir do treino feito hoje (ou do próximo) e do que foi comido. */
export function cardioFor(h: HistoryInput): CardioSuggestion | null {
  if (!h.activePlan) return null;
  const local = (iso: string) => localDate(iso, h.timezone);
  const date = localDate(h.now, h.timezone);
  const doneToday = h.workouts.find((w) => w.status === 'completed' && w.completedAt && local(w.completedAt) === date);
  const running = h.workouts.find((w) => w.status === 'in_progress');
  const key = (running ?? doneToday)?.dayKey;
  const day = h.activePlan.content.days.find((d) => d.key === key) ?? nextPlanDay(h.activePlan, h.workouts);

  const perDay = new Map<string, number>();
  for (const m of h.meals) perDay.set(local(m.eatenAt), (perDay.get(local(m.eatenAt)) ?? 0) + m.energyKcal);
  const target = h.nutritionTargets?.energyKcal ?? Infinity;
  const recent = [1, 2, 3].map((n) => perDay.get(localDate(new Date(h.now.getTime() - n * 86_400_000), h.timezone)) ?? 0).filter((k) => k >= 800);
  // um dia só não é tendência: hoje vale sozinho, os anteriores valem pela média
  const average = recent.length >= 2 ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
  const weight = h.progress.filter((p) => p.weightKg !== null).sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))[0]?.weightKg;
  return suggestCardio({
    interview: h.interview, day, date, activities: h.activities ?? [], checkIn: h.checkIns.find((c) => c.date === date) ?? null,
    overTargetKcal: Math.max(0, (perDay.get(date) ?? 0) - target, average - target), weightKg: weight ?? h.interview.weightKg,
  });
}
