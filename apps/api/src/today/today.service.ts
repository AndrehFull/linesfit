import { Injectable } from '@nestjs/common';
import { todaySchema, type Today, type Workout } from '@linesfit/contracts';
import type { Database } from '@linesfit/database';
import { activityNote, adjustDayForCheckIn, computeStatusSignals, findExercise, streakWeeks, suggestLoads } from '@linesfit/engine';
import { cardioFor } from '../activities/cardio.js';
import { CoachService } from '../coach/coach.service.js';
import { greetingFor, localDate, localHour } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { sumTotals } from '../domain/nutrition-math.js';
import { activeTrainingPlan, findCheckInByDate, findUser, loadMeals, loadWorkouts } from '../domain/queries.js';
import { nextPlanDay } from '../domain/rotation.js';
import { HistoryService } from '../history/history.service.js';
import { PlansService } from '../plans/plans.service.js';

@Injectable()
export class TodayService {
  constructor(
    @InjectDb() private readonly db: Database,
    private readonly history: HistoryService,
    private readonly plans: PlansService,
    private readonly coach: CoachService,
  ) {}

  async today(user: AuthUser, now = new Date()): Promise<Today> {
    const date = localDate(user.timezone, now);
    const [me, history, checkIn, meals, dayTargets, latest, counters] = await Promise.all([
      findUser(this.db, user),
      this.history.load(user, { now }),
      findCheckInByDate(this.db, user, date),
      loadMeals(this.db, user, { localDate: { date, timezone: user.timezone } }),
      this.plans.dayTargets(user, date),
      this.coach.latestCoachMessage(user),
      this.coach.counters(user, now),
    ]);
    const firstName = me?.displayName?.trim().split(/\s+/)[0];
    const plan = history?.activePlan ?? (await activeTrainingPlan(this.db, user));
    const workouts: Workout[] = history?.workouts ?? (plan ? await loadWorkouts(this.db, user, { limit: 30 }) : []);

    let nextWorkout: Today['nextWorkout'] = null;
    if (plan) {
      const completed = workouts.filter((w) => w.status === 'completed');
      const inProgress = workouts.find((w) => w.status === 'in_progress') ?? null;
      const completedToday = completed.some((w) => w.completedAt && localDate(user.timezone, new Date(w.completedAt)) === date);
      const inPlanDay = inProgress?.dayKey ? plan.content.days.find((d) => d.key === inProgress.dayKey) : undefined;
      let day;
      let note: string | null = null;
      if (inProgress && inPlanDay) {
        // em andamento: usa o snapshot já ajustado no início do treino
        day = { ...inPlanDay, name: inProgress.name, exercises: inProgress.plannedExercises.length ? inProgress.plannedExercises : inPlanDay.exercises };
      } else if (inProgress?.plannedExercises.length) {
        // treino avulso, fora dos dias do plano
        const focus = [...new Set(inProgress.plannedExercises.flatMap((e) => findExercise(e.exerciseId)?.primary ?? []))];
        day = { key: '★', name: inProgress.name, focus, exercises: inProgress.plannedExercises };
      } else {
        const adjusted = adjustDayForCheckIn(nextPlanDay(plan, workouts), checkIn);
        day = adjusted.day;
        const tired = completedToday ? null : activityNote(day, history?.activities ?? [], date);
        note = [adjusted.note, tired].filter(Boolean).join(' ') || null;
      }
      nextWorkout = {
        planId: plan.id,
        day,
        suggestions: suggestLoads(day.exercises, completed, now),
        inProgressWorkoutId: inProgress?.id ?? null,
        completedToday,
        adjustedForCheckIn: note,
        cardio: history ? cardioFor(history) : null,
      };
    }

    return todaySchema.parse({
      date,
      greeting: `${greetingFor(localHour(user.timezone, now))}${firstName ? `, ${firstName}` : ''}!`,
      onboardingCompleted: me?.onboardingCompletedAt != null,
      signals: history ? computeStatusSignals(history) : [],
      checkIn,
      nextWorkout,
      nutrition: { ...sumTotals(meals), ...dayTargets },
      activities: (history?.activities ?? []).filter((a) => a.date === date),
      latestCoachMessage: latest,
      unreadCoachMessages: counters.unread,
      pendingProposals: counters.pendingProposals,
      streakWeeks: history ? streakWeeks(history) : 0,
    });
  }
}
