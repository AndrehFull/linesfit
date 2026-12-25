import { Injectable } from '@nestjs/common';
import { interviewSchema } from '@linesfit/contracts';
import type { Database } from '@linesfit/database';
import { daysAgo, localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import {
  activeNutritionTargets, activeTrainingPlan, loadActivities, latestInterview, loadCheckIns, loadMeals, loadProgress, loadWorkouts,
} from '../domain/queries.js';
import type { HistoryInput } from '../engine/engine-types.js';

export interface HistoryWindow {
  /** janela de treinos em dias (padrão 120) */
  workoutDays?: number;
  /** janela de refeições em dias (padrão 35) */
  mealDays?: number;
  /** janela de check-ins em dias (padrão 42) */
  checkInDays?: number;
  /** janela de progresso corporal em dias (padrão: tudo) */
  progressDays?: number;
  now?: Date;
}

/**
 * Monta o `HistoryInput` que o engine consome (métricas, alertas, coach) a partir do banco.
 * Ponto central de integração da onda 2.
 */
@Injectable()
export class HistoryService {
  constructor(@InjectDb() private readonly db: Database) {}

  /** null quando o usuário ainda não respondeu a entrevista (sem perfil não há métrica). */
  async load(user: AuthUser, window: HistoryWindow = {}): Promise<HistoryInput | null> {
    const now = window.now ?? new Date();
    const interviewRow = await latestInterview(this.db, user);
    if (!interviewRow) return null;
    const checkInSince = localDate(user.timezone, daysAgo(window.checkInDays ?? 42, now));
    const [activePlan, workouts, progress, checkIns, meals, nutritionTargets, activities] = await Promise.all([
      activeTrainingPlan(this.db, user),
      loadWorkouts(this.db, user, { since: daysAgo(window.workoutDays ?? 120, now) }),
      loadProgress(this.db, user, window.progressDays ? { since: daysAgo(window.progressDays, now) } : {}),
      loadCheckIns(this.db, user, { sinceDate: checkInSince }),
      loadMeals(this.db, user, { since: daysAgo(window.mealDays ?? 35, now) }),
      activeNutritionTargets(this.db, user),
      loadActivities(this.db, user, { sinceDate: localDate(user.timezone, daysAgo(35, now)) }),
    ]);
    return {
      now,
      timezone: user.timezone,
      interview: interviewSchema.parse(interviewRow.responses),
      activePlan,
      workouts,
      progress,
      checkIns,
      meals,
      nutritionTargets,
      activities,
    };
  }
}
