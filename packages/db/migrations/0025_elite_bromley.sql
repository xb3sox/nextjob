-- Online rollout (hand-edited), as 0024: nullable columns without a
-- default only change the catalog, but take a brief ACCESS EXCLUSIVE lock
-- on each table. lock_timeout fails the migration fast instead of queueing
-- behind a long transaction and blocking the table; if it times out,
-- nothing changed (the migration runs in one transaction) and db:migrate
-- can be run again. One ALTER per table takes each lock once. Existing rows
-- keep NULL: quiet hours stay in UTC and notifications in English until the
-- candidate's settings or devices report otherwise, and every phone is due
-- its first digest.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "notification_state"
  ADD COLUMN IF NOT EXISTS "time_zone" text,
  ADD COLUMN IF NOT EXISTS "locale" text;--> statement-breakpoint
ALTER TABLE "push_device"
  ADD COLUMN IF NOT EXISTS "time_zone" text,
  ADD COLUMN IF NOT EXISTS "locale" text,
  ADD COLUMN IF NOT EXISTS "last_digest_sent_at" timestamp;
