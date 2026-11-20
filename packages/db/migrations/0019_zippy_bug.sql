ALTER TABLE "application_event" ADD COLUMN "sequence" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Hand-added: number any existing events per application, oldest first
-- (created_at, then id as a stable tie-breaker), so legacy timelines keep
-- their order once hydration sorts by sequence.
UPDATE "application_event" AS ae SET "sequence" = ranked.seq FROM (SELECT "id", (row_number() OVER (PARTITION BY "application_id" ORDER BY "created_at", "id") - 1)::integer AS seq FROM "application_event") AS ranked WHERE ae."id" = ranked."id";--> statement-breakpoint
ALTER TABLE "application_event" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "work_modes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "require_approval_before_submit" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "require_approval_for_profile_changes" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "autopilot_mode" text DEFAULT 'review_first' NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "auto_apply_min_match_score" integer DEFAULT 85 NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "daily_application_cap" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "auto_apply_keywords" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "career_preference" ADD COLUMN "automation_paused" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reusable_answer" ADD COLUMN "is_approved_for_reuse" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "application_event_userId_idx" ON "application_event" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "application_event" ADD CONSTRAINT "application_event_idempotency_unique" UNIQUE("application_id","idempotency_key");