/**
 * Consultas de leitura reutilizáveis, sempre escopadas por tenant_id + user_id.
 * Usadas por services, export, HistoryService e (onda 2) ferramentas do coach.
 */
import { bodyScanSchema, type BodyScan } from '@linesfit/contracts';
import type { Activity, CheckIn, Meal, ProgressEntry, TrainingPlan, Workout } from '@linesfit/contracts';
import {
  activities, and, asc, bodyScans, checkIns, storedObjects, desc, eq, gte, inArray, interviewResponses, lt, mealItems, meals, progressEntries, sql,
  generatedPlans, users, workoutSets, workouts, type AnyPgColumn, type DbExecutor, type SQL,
} from '@linesfit/database';
import type { AuthUser } from '../common/types.js';
import {
  toActivity, toCheckIn, toMeal, toNutritionTargets, toProgressEntry, toTrainingPlan, toWorkout,
  type InterviewRow, type MealItemRow, type PlanRow, type UserRow, type WorkoutRow, type WorkoutSetRow,
} from './mappers.js';

type Scoped = { tenantId: AnyPgColumn; userId: AnyPgColumn };
export type Scope = Pick<AuthUser, 'tenantId' | 'userId'>;

/** Filtro obrigatório de posse: tenant + usuário. */
export function owned(table: Scoped, user: Scope): SQL {
  return and(eq(table.tenantId, user.tenantId), eq(table.userId, user.userId)) as SQL;
}

export async function findUser(db: DbExecutor, user: Scope): Promise<UserRow | null> {
  const [row] = await db.select().from(users).where(and(eq(users.id, user.userId), eq(users.tenantId, user.tenantId))).limit(1);
  return row ?? null;
}

export async function latestInterview(db: DbExecutor, user: Scope): Promise<InterviewRow | null> {
  const [row] = await db.select().from(interviewResponses).where(owned(interviewResponses, user)).orderBy(desc(interviewResponses.version)).limit(1);
  return row ?? null;
}

export async function activePlanRow(db: DbExecutor, user: Scope, type: 'training' | 'nutrition'): Promise<PlanRow | null> {
  const [row] = await db.select().from(generatedPlans)
    .where(and(owned(generatedPlans, user), eq(generatedPlans.type, type), eq(generatedPlans.status, 'active')))
    .orderBy(desc(generatedPlans.version)).limit(1);
  return row ?? null;
}

export async function activeTrainingPlan(db: DbExecutor, user: Scope): Promise<TrainingPlan | null> {
  const row = await activePlanRow(db, user, 'training');
  return row ? toTrainingPlan(row) : null;
}

export async function activeNutritionTargets(db: DbExecutor, user: Scope) {
  return toNutritionTargets(await activePlanRow(db, user, 'nutrition'));
}

export async function listTrainingPlans(db: DbExecutor, user: Scope): Promise<TrainingPlan[]> {
  const rows = await db.select().from(generatedPlans)
    .where(and(owned(generatedPlans, user), eq(generatedPlans.type, 'training')))
    .orderBy(desc(generatedPlans.version), desc(generatedPlans.createdAt));
  return rows.map(toTrainingPlan);
}

export async function setsByWorkout(db: DbExecutor, user: Scope, workoutIds: string[]): Promise<Map<string, WorkoutSetRow[]>> {
  const map = new Map<string, WorkoutSetRow[]>();
  if (workoutIds.length === 0) return map;
  const rows = await db.select().from(workoutSets)
    .where(and(eq(workoutSets.tenantId, user.tenantId), inArray(workoutSets.workoutId, workoutIds)));
  for (const row of rows) {
    const list = map.get(row.workoutId) ?? [];
    list.push(row);
    map.set(row.workoutId, list);
  }
  return map;
}

export async function findWorkoutRow(db: DbExecutor, user: Scope, id: string): Promise<WorkoutRow | null> {
  const [row] = await db.select().from(workouts).where(and(owned(workouts, user), eq(workouts.id, id))).limit(1);
  return row ?? null;
}

/** Apaga o treino só se ainda estiver em andamento: o histórico concluído nunca sai por aqui. Séries saem em cascata. */
export async function deleteOpenWorkout(db: DbExecutor, user: Scope, id: string): Promise<boolean> {
  const gone = await db.delete(workouts)
    .where(and(owned(workouts, user), eq(workouts.id, id), eq(workouts.status, 'in_progress'))).returning({ id: workouts.id });
  return gone.length > 0;
}

export async function loadWorkout(db: DbExecutor, user: Scope, id: string): Promise<Workout | null> {
  const row = await findWorkoutRow(db, user, id);
  if (!row) return null;
  const sets = await setsByWorkout(db, user, [row.id]);
  return toWorkout(row, sets.get(row.id) ?? []);
}

export interface WorkoutQuery { since?: Date; limit?: number; status?: 'in_progress' | 'completed' }

export async function workoutRows(db: DbExecutor, user: Scope, q: WorkoutQuery = {}): Promise<WorkoutRow[]> {
  const conditions: SQL[] = [owned(workouts, user)];
  if (q.since) conditions.push(gte(workouts.startedAt, q.since));
  if (q.status) conditions.push(eq(workouts.status, q.status));
  const query = db.select().from(workouts).where(and(...conditions)).orderBy(desc(workouts.startedAt));
  return q.limit ? query.limit(q.limit) : query;
}

/** Treinos completos (com séries), mais recentes primeiro. */
export async function loadWorkouts(db: DbExecutor, user: Scope, q: WorkoutQuery = {}): Promise<Workout[]> {
  const rows = await workoutRows(db, user, q);
  const sets = await setsByWorkout(db, user, rows.map((r) => r.id));
  return rows.map((row) => toWorkout(row, sets.get(row.id) ?? []));
}

export async function itemsByMeal(db: DbExecutor, user: Scope, mealIds: string[]): Promise<Map<string, MealItemRow[]>> {
  const map = new Map<string, MealItemRow[]>();
  if (mealIds.length === 0) return map;
  const rows = await db.select().from(mealItems).where(and(eq(mealItems.tenantId, user.tenantId), inArray(mealItems.mealId, mealIds)));
  for (const row of rows) {
    const list = map.get(row.mealId) ?? [];
    list.push(row);
    map.set(row.mealId, list);
  }
  return map;
}

export interface MealQuery {
  since?: Date;
  /** dia local (YYYY-MM-DD) no fuso informado */
  localDate?: { date: string; timezone: string };
}

/** Refeições com itens, em ordem cronológica. */
export async function loadMeals(db: DbExecutor, user: Scope, q: MealQuery = {}): Promise<Meal[]> {
  const conditions: SQL[] = [owned(meals, user)];
  if (q.since) conditions.push(gte(meals.eatenAt, q.since));
  if (q.localDate) {
    conditions.push(sql`(${meals.eatenAt} AT TIME ZONE ${q.localDate.timezone})::date = ${q.localDate.date}::date`);
  }
  const rows = await db.select().from(meals).where(and(...conditions)).orderBy(asc(meals.eatenAt));
  const items = await itemsByMeal(db, user, rows.map((r) => r.id));
  return rows.map((row) => toMeal(row, items.get(row.id) ?? []));
}

export async function loadProgress(db: DbExecutor, user: Scope, q: { since?: Date; before?: Date; limit?: number } = {}): Promise<ProgressEntry[]> {
  const conditions: SQL[] = [owned(progressEntries, user)];
  if (q.since) conditions.push(gte(progressEntries.recordedAt, q.since));
  if (q.before) conditions.push(lt(progressEntries.recordedAt, q.before));
  const query = db.select().from(progressEntries).where(and(...conditions)).orderBy(desc(progressEntries.recordedAt));
  const rows = q.limit ? await query.limit(q.limit) : await query;
  return rows.map(toProgressEntry);
}

/** Mais recentes primeiro. */
export async function loadActivities(db: DbExecutor, user: Scope, q: { sinceDate?: string } = {}): Promise<Activity[]> {
  const conditions: SQL[] = [owned(activities, user)];
  if (q.sinceDate) conditions.push(gte(activities.date, q.sinceDate));
  const rows = await db.select().from(activities).where(and(...conditions)).orderBy(desc(activities.date), desc(activities.createdAt));
  return rows.map(toActivity);
}

/** Avaliações corporais, mais recentes primeiro. */
export async function loadBodyScans(db: DbExecutor, user: Scope): Promise<BodyScan[]> {
  const rows = await db.select().from(bodyScans).where(owned(bodyScans, user)).orderBy(desc(bodyScans.date), desc(bodyScans.createdAt));
  const photos = rows.length ? await db.select({ id: storedObjects.id, view: storedObjects.view, scanId: storedObjects.bodyScanId }).from(storedObjects)
    .where(and(eq(storedObjects.tenantId, user.tenantId), inArray(storedObjects.bodyScanId, rows.map((r) => r.id)))) : [];
  return rows.map((r) => bodyScanSchema.parse({
    ...(r.result as object), id: r.id, date: r.date, createdAt: r.createdAt.toISOString(),
    photos: photos.filter((p) => p.scanId === r.id).map(({ id, view }) => ({ id, view })),
  }));
}

export async function loadCheckIns(db: DbExecutor, user: Scope, q: { sinceDate?: string } = {}): Promise<CheckIn[]> {
  const conditions: SQL[] = [owned(checkIns, user)];
  if (q.sinceDate) conditions.push(gte(checkIns.date, q.sinceDate));
  const rows = await db.select().from(checkIns).where(and(...conditions)).orderBy(desc(checkIns.date));
  return rows.map(toCheckIn);
}

export async function findCheckInByDate(db: DbExecutor, user: Scope, date: string): Promise<CheckIn | null> {
  const [row] = await db.select().from(checkIns).where(and(owned(checkIns, user), eq(checkIns.date, date))).limit(1);
  return row ? toCheckIn(row) : null;
}
