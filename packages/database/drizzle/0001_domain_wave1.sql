CREATE TYPE "public"."alert_severity" AS ENUM('info', 'warning');--> statement-breakpoint
CREATE TYPE "public"."coach_note_category" AS ENUM('injury', 'preference', 'routine', 'goal', 'nutrition', 'other');--> statement-breakpoint
CREATE TYPE "public"."coach_role" AS ENUM('user', 'coach', 'system');--> statement-breakpoint
CREATE TYPE "public"."coach_trigger" AS ENUM('user_message', 'check_in', 'post_workout', 'meal_logged', 'daily_briefing', 'weekly_review', 'alert');--> statement-breakpoint
CREATE TYPE "public"."meal_source" AS ENUM('manual', 'photo');--> statement-breakpoint
CREATE TYPE "public"."meal_type" AS ENUM('breakfast', 'lunch', 'snack', 'dinner', 'supper', 'other');--> statement-breakpoint
CREATE TYPE "public"."proposal_kind" AS ENUM('swap_exercise', 'adjust_volume', 'deload', 'new_block', 'reduce_days', 'nutrition_target', 'other');--> statement-breakpoint
CREATE TYPE "public"."proposal_status" AS ENUM('pending', 'accepted', 'rejected', 'expired');--> statement-breakpoint
CREATE TYPE "public"."workout_status" AS ENUM('in_progress', 'completed');--> statement-breakpoint
CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"sleep_quality" integer NOT NULL,
	"sleep_hours" real,
	"energy" integer NOT NULL,
	"soreness" integer NOT NULL,
	"stress" integer NOT NULL,
	"pain_locations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_alerts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"severity" "alert_severity" NOT NULL,
	"message" text NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exercise_id" text,
	"dedupe_key" text NOT NULL,
	"proposal_id" uuid,
	"message_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"ai_run_id" uuid,
	"role" "coach_role" NOT NULL,
	"trigger" "coach_trigger" NOT NULL,
	"content" text NOT NULL,
	"proposal_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"safety" "safety_severity",
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"source_message_id" uuid,
	"category" "coach_note_category" NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "coach_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"ai_run_id" uuid,
	"kind" "proposal_kind" NOT NULL,
	"title" text NOT NULL,
	"rationale" text NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "proposal_status" DEFAULT 'pending' NOT NULL,
	"decided_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"applied_plan_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meal_items" ALTER COLUMN "energy_kcal" SET DATA TYPE real;--> statement-breakpoint
ALTER TABLE "meals" ALTER COLUMN "energy_kcal" SET DATA TYPE real;--> statement-breakpoint
ALTER TABLE "meal_items" ADD COLUMN "food_id" text;--> statement-breakpoint
ALTER TABLE "meal_items" ADD COLUMN "grams" real;--> statement-breakpoint
ALTER TABLE "meal_items" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "meals" ADD COLUMN "meal_type" "meal_type" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "meals" ADD COLUMN "source" "meal_source" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "timezone" text DEFAULT 'America/Sao_Paulo' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "onboarding_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "exercise_id" text NOT NULL;--> statement-breakpoint
ALTER TABLE "workout_sets" ADD COLUMN "rpe" real;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "day_key" text;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "status" "workout_status" DEFAULT 'in_progress' NOT NULL;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "perceived_effort" real;--> statement-breakpoint
ALTER TABLE "workouts" ADD COLUMN "planned_exercises" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_alerts" ADD CONSTRAINT "coach_alerts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_alerts" ADD CONSTRAINT "coach_alerts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_alerts" ADD CONSTRAINT "coach_alerts_proposal_id_coach_proposals_id_fk" FOREIGN KEY ("proposal_id") REFERENCES "public"."coach_proposals"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_alerts" ADD CONSTRAINT "coach_alerts_message_id_coach_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."coach_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_messages" ADD CONSTRAINT "coach_messages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_messages" ADD CONSTRAINT "coach_messages_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_messages" ADD CONSTRAINT "coach_messages_ai_run_id_ai_usage_log_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_usage_log"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_notes" ADD CONSTRAINT "coach_notes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_notes" ADD CONSTRAINT "coach_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_notes" ADD CONSTRAINT "coach_notes_source_message_id_coach_messages_id_fk" FOREIGN KEY ("source_message_id") REFERENCES "public"."coach_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_proposals" ADD CONSTRAINT "coach_proposals_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_proposals" ADD CONSTRAINT "coach_proposals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_proposals" ADD CONSTRAINT "coach_proposals_ai_run_id_ai_usage_log_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "public"."ai_usage_log"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "coach_proposals" ADD CONSTRAINT "coach_proposals_applied_plan_id_generated_plans_id_fk" FOREIGN KEY ("applied_plan_id") REFERENCES "public"."generated_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "check_ins_user_date_uidx" ON "check_ins" USING btree ("user_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "coach_alerts_user_dedupe_uidx" ON "coach_alerts" USING btree ("user_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "coach_messages_user_created_idx" ON "coach_messages" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "coach_notes_user_created_idx" ON "coach_notes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "coach_proposals_user_status_idx" ON "coach_proposals" USING btree ("user_id","status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_uidx" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "consents_user_purpose_idx" ON "consents" USING btree ("user_id","purpose","decided_at");--> statement-breakpoint
CREATE INDEX "generated_plans_user_type_idx" ON "generated_plans" USING btree ("user_id","type","version");--> statement-breakpoint
CREATE UNIQUE INDEX "generated_plans_one_active_uidx" ON "generated_plans" USING btree ("user_id","type") WHERE "generated_plans"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "interview_responses_user_version_uidx" ON "interview_responses" USING btree ("user_id","version");--> statement-breakpoint
CREATE INDEX "meal_items_meal_idx" ON "meal_items" USING btree ("meal_id");--> statement-breakpoint
CREATE INDEX "meals_user_eaten_idx" ON "meals" USING btree ("user_id","eaten_at");--> statement-breakpoint
CREATE INDEX "progress_entries_user_recorded_idx" ON "progress_entries" USING btree ("user_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uidx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "workout_sets_workout_exercise_set_uidx" ON "workout_sets" USING btree ("workout_id","exercise_id","set_number");--> statement-breakpoint
CREATE INDEX "workouts_user_started_idx" ON "workouts" USING btree ("user_id","started_at");--> statement-breakpoint
CREATE INDEX "workouts_user_status_idx" ON "workouts" USING btree ("user_id","status");