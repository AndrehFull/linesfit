import { sql } from 'drizzle-orm';
import { boolean, date, index, integer, jsonb, pgEnum, pgTable, real, text, timestamp, unique, uniqueIndex, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';

const timestamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
};

export const subscriptionStatus = pgEnum('subscription_status', ['inactive', 'trialing', 'active', 'past_due', 'canceled']);
export const planKind = pgEnum('plan_kind', ['personal', 'free', 'pro']);
export const consentDecision = pgEnum('consent_decision', ['granted', 'denied', 'revoked']);
export const confidenceLevel = pgEnum('confidence_level', ['low', 'moderate', 'high']);
export const generatedPlanType = pgEnum('generated_plan_type', ['training', 'nutrition']);
export const generatedPlanStatus = pgEnum('generated_plan_status', ['draft', 'active', 'archived']);
export const safetySeverity = pgEnum('safety_severity', ['info', 'warning', 'blocking', 'urgent']);
export const workoutStatus = pgEnum('workout_status', ['in_progress', 'completed']);
export const mealType = pgEnum('meal_type', ['breakfast', 'lunch', 'snack', 'dinner', 'supper', 'other']);
export const mealSource = pgEnum('meal_source', ['manual', 'photo']);
export const coachRole = pgEnum('coach_role', ['user', 'coach', 'system']);
export const coachTrigger = pgEnum('coach_trigger', ['user_message', 'check_in', 'post_workout', 'meal_logged', 'daily_briefing', 'weekly_review', 'alert']);
export const coachNoteCategory = pgEnum('coach_note_category', ['injury', 'preference', 'routine', 'goal', 'nutrition', 'other']);
export const proposalKind = pgEnum('proposal_kind', ['swap_exercise', 'adjust_volume', 'deload', 'new_block', 'reduce_days', 'nutrition_target', 'other']);
export const proposalStatus = pgEnum('proposal_status', ['pending', 'accepted', 'rejected', 'expired']);
export const alertSeverity = pgEnum('alert_severity', ['info', 'warning']);

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(), name: text('name').notNull(), ...timestamps,
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  email: text('email').notNull(), displayName: text('display_name'), passwordHash: text('password_hash'),
  plan: planKind('plan').default('personal').notNull(),
  subscriptionStatus: subscriptionStatus('subscription_status').default('inactive').notNull(),
  timezone: text('timezone').default('America/Sao_Paulo').notNull(),
  onboardingCompletedAt: timestamp('onboarding_completed_at', { withTimezone: true }), ...timestamps,
}, (table) => [
  uniqueIndex('users_tenant_email_uidx').on(table.tenantId, table.email),
  /** e-mail é normalizado (lowercase) pela API e único globalmente: login não conhece o tenant */
  uniqueIndex('users_email_uidx').on(table.email),
]);

export const sessions = pgTable('sessions', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** sha256 hex do token; o token em si só existe no cookie */
  tokenHash: text('token_hash').notNull(), expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  userAgent: text('user_agent'), lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(), ...timestamps,
}, (table) => [
  uniqueIndex('sessions_token_hash_uidx').on(table.tokenHash),
  index('sessions_user_idx').on(table.userId),
  index('sessions_expires_idx').on(table.expiresAt),
]);

export const consents = pgTable('consents', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), purpose: text('purpose').notNull(),
  documentVersion: text('document_version').notNull(), decision: consentDecision('decision').notNull(),
  decidedAt: timestamp('decided_at', { withTimezone: true }).defaultNow().notNull(), ...timestamps,
}, (table) => [index('consents_user_purpose_idx').on(table.userId, table.purpose, table.decidedAt)]);

export const interviewResponses = pgTable('interview_responses', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(), responses: jsonb('responses').notNull(), ...timestamps,
}, (table) => [uniqueIndex('interview_responses_user_version_uidx').on(table.userId, table.version)]);

export const aiUsageLog = pgTable('ai_usage_log', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }), task: text('task').notNull(),
  provider: text('provider').notNull(), model: text('model').notNull(), promptVersion: text('prompt_version').notNull(),
  inputTokens: integer('input_tokens'), outputTokens: integer('output_tokens'), costUsdMicros: integer('cost_usd_micros'),
  latencyMs: integer('latency_ms'), succeeded: boolean('succeeded').notNull(), ...timestamps,
});

export const storedObjects = pgTable('stored_objects', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  objectKey: text('object_key').notNull(), purpose: text('purpose').notNull(), mimeType: text('mime_type').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }), deletedAt: timestamp('deleted_at', { withTimezone: true }),
  /** onde está o arquivo: disk (volume da VPS) ou s3 (R2) */
  storage: text('storage').default('disk').notNull(), view: text('view'),
  bodyScanId: uuid('body_scan_id').references((): AnyPgColumn => bodyScans.id, { onDelete: 'cascade' }), ...timestamps,
}, (table) => [uniqueIndex('stored_objects_key_uidx').on(table.objectKey), index('stored_objects_scan_idx').on(table.bodyScanId)]);

export const bodyScans = pgTable('body_scans', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }), confidence: confidenceLevel('confidence'),
  result: jsonb('result').notNull(), requiresReview: boolean('requires_review').default(true).notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  /** dia local do usuário */
  date: date('date', { mode: 'string' }).notNull(), ...timestamps,
}, (table) => [index('body_scans_user_date_idx').on(table.userId, table.date)]);

export const generatedPlans = pgTable('generated_plans', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  type: generatedPlanType('type').notNull(), status: generatedPlanStatus('status').default('draft').notNull(), version: integer('version').notNull(),
  inputSnapshot: jsonb('input_snapshot').notNull(), content: jsonb('content').notNull(), rationale: text('rationale').notNull(), ...timestamps,
}, (table) => [
  index('generated_plans_user_type_idx').on(table.userId, table.type, table.version),
  /** no máximo um plano ativo por tipo (treino / nutrição) por usuário */
  uniqueIndex('generated_plans_one_active_uidx').on(table.userId, table.type).where(sql`${table.status} = 'active'`),
]);

export const workouts = pgTable('workouts', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), generatedPlanId: uuid('generated_plan_id').references(() => generatedPlans.id, { onDelete: 'set null' }),
  name: text('name').notNull(), scheduledAt: timestamp('scheduled_at', { withTimezone: true }), startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }), notes: text('notes'),
  dayKey: text('day_key'), status: workoutStatus('status').default('in_progress').notNull(), perceivedEffort: real('perceived_effort'),
  /** snapshot dos PlanExercise do dia no momento do início (o plano pode mudar depois) */
  plannedExercises: jsonb('planned_exercises').default([]).notNull(), ...timestamps,
}, (table) => [
  index('workouts_user_started_idx').on(table.userId, table.startedAt),
  index('workouts_user_status_idx').on(table.userId, table.status),
  /** no máximo um treino em andamento por usuário */
  uniqueIndex('workouts_one_in_progress_uidx').on(table.userId).where(sql`${table.status} = 'in_progress'`),
]);

export const workoutSets = pgTable('workout_sets', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  workoutId: uuid('workout_id').notNull().references(() => workouts.id, { onDelete: 'cascade' }), exerciseName: text('exercise_name').notNull(),
  position: integer('position').notNull(), setNumber: integer('set_number').notNull(), loadKg: real('load_kg'), repetitions: integer('repetitions'),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  exerciseId: text('exercise_id').notNull(), rpe: real('rpe'), ...timestamps,
}, (table) => [uniqueIndex('workout_sets_workout_exercise_set_uidx').on(table.workoutId, table.exerciseId, table.setNumber)]);

export const meals = pgTable('meals', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  eatenAt: timestamp('eaten_at', { withTimezone: true }).notNull(), energyKcal: real('energy_kcal'), proteinGrams: real('protein_grams'),
  carbohydrateGrams: real('carbohydrate_grams'), fatGrams: real('fat_grams'), reviewed: boolean('reviewed').default(false).notNull(),
  mealType: mealType('meal_type').default('other').notNull(), source: mealSource('source').default('manual').notNull(), ...timestamps,
}, (table) => [index('meals_user_eaten_idx').on(table.userId, table.eatenAt)]);

export const mealItems = pgTable('meal_items', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  mealId: uuid('meal_id').notNull().references(() => meals.id, { onDelete: 'cascade' }), name: text('name').notNull(),
  portionDescription: text('portion_description'), preparation: text('preparation'), confidence: confidenceLevel('confidence'),
  energyKcal: real('energy_kcal'), proteinGrams: real('protein_grams'), carbohydrateGrams: real('carbohydrate_grams'), fatGrams: real('fat_grams'),
  foodId: text('food_id'), grams: real('grams'), position: integer('position').default(0).notNull(), ...timestamps,
}, (table) => [index('meal_items_meal_idx').on(table.mealId)]);

export const progressEntries = pgTable('progress_entries', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), photoObjectId: uuid('photo_object_id').references(() => storedObjects.id, { onDelete: 'set null' }),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(), weightKg: real('weight_kg'), measurements: jsonb('measurements'), notes: text('notes'), ...timestamps,
}, (table) => [index('progress_entries_user_recorded_idx').on(table.userId, table.recordedAt)]);

/** Cardio e outras atividades fora do treino de força. */
/** Refeições do cardápio combinadas com o coach; date nula = todos os dias. */
export const menuChanges = pgTable('menu_changes', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mealType: mealType('meal_type').notNull(), date: date('date', { mode: 'string' }), title: text('title').notNull(), items: jsonb('items').notNull(), ...timestamps,
}, (table) => [unique('menu_changes_user_meal_date_uq').on(table.userId, table.mealType, table.date).nullsNotDistinct()]);

export const activities = pgTable('activities', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** dia local do usuário (fuso users.timezone) */
  date: date('date', { mode: 'string' }).notNull(),
  kind: text('kind').notNull(), minutes: integer('minutes').notNull(), distanceKm: real('distance_km'), intensity: text('intensity').notNull(),
  energyKcal: integer('energy_kcal').notNull(), ...timestamps,
}, (table) => [index('activities_user_date_idx').on(table.userId, table.date)]);

export const safetyFlags = pgTable('safety_flags', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }), aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  rule: text('rule').notNull(), severity: safetySeverity('severity').notNull(), context: jsonb('context'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }), resolution: text('resolution'), ...timestamps,
});

export const checkIns = pgTable('check_ins', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** dia local do usuário (fuso users.timezone) */
  date: date('date', { mode: 'string' }).notNull(),
  sleepQuality: integer('sleep_quality').notNull(), sleepHours: real('sleep_hours'), energy: integer('energy').notNull(),
  soreness: integer('soreness').notNull(), stress: integer('stress').notNull(),
  painLocations: jsonb('pain_locations').$type<string[]>().default([]).notNull(), notes: text('notes').default('').notNull(), ...timestamps,
}, (table) => [uniqueIndex('check_ins_user_date_uidx').on(table.userId, table.date)]);

export const coachMessages = pgTable('coach_messages', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  role: coachRole('role').notNull(), trigger: coachTrigger('trigger').notNull(), content: text('content').notNull(),
  proposalIds: jsonb('proposal_ids').$type<string[]>().default([]).notNull(), safety: safetySeverity('safety'),
  readAt: timestamp('read_at', { withTimezone: true }), ...timestamps,
}, (table) => [index('coach_messages_user_created_idx').on(table.userId, table.createdAt)]);

export const coachNotes = pgTable('coach_notes', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sourceMessageId: uuid('source_message_id').references(() => coachMessages.id, { onDelete: 'set null' }),
  category: coachNoteCategory('category').notNull(), content: text('content').notNull(), ...timestamps,
}, (table) => [index('coach_notes_user_created_idx').on(table.userId, table.createdAt)]);

export const coachProposals = pgTable('coach_proposals', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  kind: proposalKind('kind').notNull(), title: text('title').notNull(), rationale: text('rationale').notNull(),
  evidence: jsonb('evidence').$type<string[]>().default([]).notNull(), payload: jsonb('payload').notNull(),
  status: proposalStatus('status').default('pending').notNull(), decidedAt: timestamp('decided_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  /** plano gerado ao aceitar (onda 2) */
  appliedPlanId: uuid('applied_plan_id').references(() => generatedPlans.id, { onDelete: 'set null' }), ...timestamps,
}, (table) => [index('coach_proposals_user_status_idx').on(table.userId, table.status, table.createdAt)]);

export const coachAlerts = pgTable('coach_alerts', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), severity: alertSeverity('severity').notNull(), message: text('message').notNull(),
  evidence: jsonb('evidence').$type<string[]>().default([]).notNull(), exerciseId: text('exercise_id'), dedupeKey: text('dedupe_key').notNull(),
  proposalId: uuid('proposal_id').references(() => coachProposals.id, { onDelete: 'set null' }),
  messageId: uuid('message_id').references(() => coachMessages.id, { onDelete: 'set null' }), ...timestamps,
}, (table) => [uniqueIndex('coach_alerts_user_dedupe_uidx').on(table.userId, table.dedupeKey)]);

/** Registro de execuções agendadas por usuário (idempotência do scheduler: 1 linha por job_key). */
export const scheduledRuns = pgTable('scheduled_runs', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** ex.: daily_briefing:2026-12-25, weekly_review:2026-W52, alert_sweep:2026-12-25 */
  jobKey: text('job_key').notNull(), succeeded: boolean('succeeded'), finishedAt: timestamp('finished_at', { withTimezone: true }), ...timestamps,
}, (table) => [uniqueIndex('scheduled_runs_user_job_uidx').on(table.userId, table.jobKey)]);
