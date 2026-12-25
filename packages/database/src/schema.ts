import { boolean, integer, jsonb, pgEnum, pgTable, real, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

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

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(), name: text('name').notNull(), ...timestamps,
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  email: text('email').notNull(), displayName: text('display_name'), passwordHash: text('password_hash'),
  plan: planKind('plan').default('personal').notNull(),
  subscriptionStatus: subscriptionStatus('subscription_status').default('inactive').notNull(), ...timestamps,
}, (table) => [uniqueIndex('users_tenant_email_uidx').on(table.tenantId, table.email)]);

export const consents = pgTable('consents', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), purpose: text('purpose').notNull(),
  documentVersion: text('document_version').notNull(), decision: consentDecision('decision').notNull(),
  decidedAt: timestamp('decided_at', { withTimezone: true }).defaultNow().notNull(), ...timestamps,
});

export const interviewResponses = pgTable('interview_responses', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(), responses: jsonb('responses').notNull(), ...timestamps,
});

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
  expiresAt: timestamp('expires_at', { withTimezone: true }), deletedAt: timestamp('deleted_at', { withTimezone: true }), ...timestamps,
}, (table) => [uniqueIndex('stored_objects_key_uidx').on(table.objectKey)]);

export const bodyScans = pgTable('body_scans', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }), confidence: confidenceLevel('confidence'),
  result: jsonb('result').notNull(), requiresReview: boolean('requires_review').default(true).notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }), ...timestamps,
});

export const generatedPlans = pgTable('generated_plans', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  type: generatedPlanType('type').notNull(), status: generatedPlanStatus('status').default('draft').notNull(), version: integer('version').notNull(),
  inputSnapshot: jsonb('input_snapshot').notNull(), content: jsonb('content').notNull(), rationale: text('rationale').notNull(), ...timestamps,
});

export const workouts = pgTable('workouts', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), generatedPlanId: uuid('generated_plan_id').references(() => generatedPlans.id, { onDelete: 'set null' }),
  name: text('name').notNull(), scheduledAt: timestamp('scheduled_at', { withTimezone: true }), startedAt: timestamp('started_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }), notes: text('notes'), ...timestamps,
});

export const workoutSets = pgTable('workout_sets', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  workoutId: uuid('workout_id').notNull().references(() => workouts.id, { onDelete: 'cascade' }), exerciseName: text('exercise_name').notNull(),
  position: integer('position').notNull(), setNumber: integer('set_number').notNull(), loadKg: real('load_kg'), repetitions: integer('repetitions'),
  perceivedExertion: real('perceived_exertion'), completedAt: timestamp('completed_at', { withTimezone: true }), ...timestamps,
});

export const meals = pgTable('meals', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  eatenAt: timestamp('eaten_at', { withTimezone: true }).notNull(), energyKcal: integer('energy_kcal'), proteinGrams: real('protein_grams'),
  carbohydrateGrams: real('carbohydrate_grams'), fatGrams: real('fat_grams'), reviewed: boolean('reviewed').default(false).notNull(), ...timestamps,
});

export const mealItems = pgTable('meal_items', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  mealId: uuid('meal_id').notNull().references(() => meals.id, { onDelete: 'cascade' }), name: text('name').notNull(),
  portionDescription: text('portion_description'), preparation: text('preparation'), confidence: confidenceLevel('confidence'),
  energyKcal: integer('energy_kcal'), proteinGrams: real('protein_grams'), carbohydrateGrams: real('carbohydrate_grams'), fatGrams: real('fat_grams'), ...timestamps,
});

export const progressEntries = pgTable('progress_entries', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }), photoObjectId: uuid('photo_object_id').references(() => storedObjects.id, { onDelete: 'set null' }),
  recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(), weightKg: real('weight_kg'), measurements: jsonb('measurements'), notes: text('notes'), ...timestamps,
});

export const safetyFlags = pgTable('safety_flags', {
  id: uuid('id').primaryKey().defaultRandom(), tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }), aiRunId: uuid('ai_run_id').references(() => aiUsageLog.id, { onDelete: 'set null' }),
  rule: text('rule').notNull(), severity: safetySeverity('severity').notNull(), context: jsonb('context'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }), resolution: text('resolution'), ...timestamps,
});
