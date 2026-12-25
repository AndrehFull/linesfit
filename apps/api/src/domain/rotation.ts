import type { PlanDay, TrainingPlan, Workout } from '@linesfit/contracts';

/**
 * Próximo dia do plano em rotação: o dia seguinte ao do último treino concluído (de qualquer versão
 * do plano cujo dayKey exista no plano atual). Sem histórico → primeiro dia.
 */
export function nextPlanDay(plan: TrainingPlan, workouts: Workout[]): PlanDay {
  const days = plan.content.days;
  const keys = days.map((d) => d.key);
  const last = workouts
    .filter((w) => w.status === 'completed' && w.dayKey !== null && keys.includes(w.dayKey))
    .sort((a, b) => Date.parse(b.completedAt ?? b.startedAt) - Date.parse(a.completedAt ?? a.startedAt))[0];
  if (!last) return days[0]!;
  const idx = keys.indexOf(last.dayKey!);
  return days[(idx + 1) % days.length]!;
}
