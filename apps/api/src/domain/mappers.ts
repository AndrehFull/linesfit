import { activitySchema, type Activity } from '@linesfit/contracts';
import type { activities } from '@linesfit/database';
/**
 * Mapeadores DB → contrato. Cada função valida a saída com o schema de @linesfit/contracts,
 * então qualquer divergência de formato estoura aqui (500 logado) em vez de vazar para o cliente.
 * Reutilizados por controllers, export, HistoryService e (onda 2) ferramentas do coach.
 */
import {
  checkInSchema, coachMessageSchema, coachNoteSchema, coachProposalSchema, interviewSchema, mealSchema, meSchema,
  nutritionTargetsSchema, planExerciseSchema, profileSchema, progressEntrySchema, trainingPlanSchema, workoutSchema,
  workoutSetSchema, workoutSummarySchema,
  type CheckIn, type CoachMessage, type CoachNote, type CoachProposal, type LoadSuggestion, type Meal, type Me,
  type NutritionTargets, type PlanExercise, type Profile, type ProgressEntry, type TrainingPlan, type Workout,
  type WorkoutSet, type WorkoutSummary,
} from '@linesfit/contracts';
import type {
  checkIns, coachMessages, coachNotes, coachProposals, generatedPlans, interviewResponses, mealItems, meals,
  progressEntries, users, workoutSets, workouts,
} from '@linesfit/database';
import { z } from 'zod';
import { iso, isoOrNull } from '../common/time.js';

export type UserRow = typeof users.$inferSelect;
export type InterviewRow = typeof interviewResponses.$inferSelect;
export type PlanRow = typeof generatedPlans.$inferSelect;
export type WorkoutRow = typeof workouts.$inferSelect;
export type WorkoutSetRow = typeof workoutSets.$inferSelect;
export type MealRow = typeof meals.$inferSelect;
export type MealItemRow = typeof mealItems.$inferSelect;
export type ProgressRow = typeof progressEntries.$inferSelect;
export type CheckInRow = typeof checkIns.$inferSelect;
export type CoachMessageRow = typeof coachMessages.$inferSelect;
export type CoachNoteRow = typeof coachNotes.$inferSelect;
export type CoachProposalRow = typeof coachProposals.$inferSelect;

const plannedExercisesSchema = z.array(planExerciseSchema);

export function toMe(user: UserRow): Me {
  return meSchema.parse({
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    onboardingCompleted: user.onboardingCompletedAt !== null,
    createdAt: iso(user.createdAt),
  });
}

export function toProfile(row: InterviewRow | null | undefined): Profile {
  if (!row) return { interview: null, version: null, updatedAt: null };
  return profileSchema.parse({ interview: interviewSchema.parse(row.responses), version: row.version, updatedAt: iso(row.createdAt) });
}

export function toTrainingPlan(row: PlanRow): TrainingPlan {
  return trainingPlanSchema.parse({
    id: row.id, version: row.version, status: row.status, rationale: row.rationale, content: row.content, createdAt: iso(row.createdAt),
  });
}

export function toNutritionTargets(row: PlanRow | null | undefined): NutritionTargets | null {
  return row ? nutritionTargetsSchema.parse(row.content) : null;
}

export function parsePlannedExercises(value: unknown): PlanExercise[] {
  return plannedExercisesSchema.parse(value ?? []);
}

export function toWorkoutSet(row: WorkoutSetRow): WorkoutSet {
  return workoutSetSchema.parse({
    id: row.id, exerciseId: row.exerciseId, exerciseName: row.exerciseName, position: row.position, setNumber: row.setNumber,
    loadKg: row.loadKg, repetitions: row.repetitions, rpe: row.rpe, completedAt: isoOrNull(row.completedAt),
  });
}

function sortSets(sets: WorkoutSetRow[]): WorkoutSetRow[] {
  return [...sets].sort((a, b) => a.position - b.position || a.setNumber - b.setNumber);
}

export function toWorkout(row: WorkoutRow, sets: WorkoutSetRow[], suggestions: LoadSuggestion[] = []): Workout {
  return workoutSchema.parse({
    id: row.id,
    planId: row.generatedPlanId,
    dayKey: row.dayKey,
    name: row.name,
    status: row.status,
    startedAt: iso(row.startedAt ?? row.createdAt),
    completedAt: isoOrNull(row.completedAt),
    perceivedEffort: row.perceivedEffort,
    notes: row.notes,
    sets: sortSets(sets).map(toWorkoutSet),
    plannedExercises: parsePlannedExercises(row.plannedExercises),
    suggestions,
  });
}

export function toWorkoutSummary(row: WorkoutRow, stats: { totalSets: number; volumeKg: number }): WorkoutSummary {
  return workoutSummarySchema.parse({
    id: row.id, name: row.name, dayKey: row.dayKey, status: row.status,
    startedAt: iso(row.startedAt ?? row.createdAt), completedAt: isoOrNull(row.completedAt),
    totalSets: stats.totalSets, volumeKg: Math.round(stats.volumeKg * 10) / 10,
  });
}

export function toProgressEntry(row: ProgressRow): ProgressEntry {
  return progressEntrySchema.parse({
    id: row.id, recordedAt: iso(row.recordedAt), weightKg: row.weightKg, measurements: row.measurements ?? {}, notes: row.notes,
  });
}

export function toCheckIn(row: CheckInRow): CheckIn {
  return checkInSchema.parse({
    id: row.id, date: row.date, createdAt: iso(row.createdAt),
    sleepQuality: row.sleepQuality,
    ...(row.sleepHours !== null ? { sleepHours: row.sleepHours } : {}),
    energy: row.energy, soreness: row.soreness, stress: row.stress,
    painLocations: row.painLocations, notes: row.notes,
  });
}

export function toMeal(row: MealRow, items: MealItemRow[]): Meal {
  return mealSchema.parse({
    id: row.id, eatenAt: iso(row.eatenAt), mealType: row.mealType, source: row.source,
    energyKcal: row.energyKcal ?? 0, proteinGrams: row.proteinGrams ?? 0,
    carbohydrateGrams: row.carbohydrateGrams ?? 0, fatGrams: row.fatGrams ?? 0,
    items: [...items].sort((a, b) => a.position - b.position).map((item) => ({
      id: item.id,
      name: item.name,
      ...(item.foodId !== null ? { foodId: item.foodId } : {}),
      ...(item.grams !== null ? { grams: item.grams } : {}),
      portionDescription: item.portionDescription ?? '',
      energyKcal: item.energyKcal ?? 0,
      proteinGrams: item.proteinGrams ?? 0,
      carbohydrateGrams: item.carbohydrateGrams ?? 0,
      fatGrams: item.fatGrams ?? 0,
      confidence: item.confidence ?? 'high',
    })),
  });
}

export function toCoachMessage(row: CoachMessageRow): CoachMessage {
  return coachMessageSchema.parse({
    id: row.id, role: row.role, trigger: row.trigger, content: row.content, proposalIds: row.proposalIds,
    safety: row.safety, createdAt: iso(row.createdAt), readAt: isoOrNull(row.readAt),
  });
}

export function toCoachNote(row: CoachNoteRow): CoachNote {
  return coachNoteSchema.parse({ id: row.id, category: row.category, content: row.content, createdAt: iso(row.createdAt) });
}

export function toCoachProposal(row: CoachProposalRow): CoachProposal {
  return coachProposalSchema.parse({
    id: row.id, kind: row.kind, title: row.title, rationale: row.rationale, evidence: row.evidence, payload: row.payload,
    status: row.status, createdAt: iso(row.createdAt), decidedAt: isoOrNull(row.decidedAt),
  });
}

export function toActivity(row: typeof activities.$inferSelect): Activity {
  return activitySchema.parse({ ...row, createdAt: row.createdAt.toISOString() });
}
