-- Online rollout (hand-edited), as 0024: nullable columns without a
-- default only change the catalog, but take a brief ACCESS EXCLUSIVE lock
-- on notification_state. lock_timeout fails the migration fast instead of
-- queueing behind a long transaction and blocking the table; if it times
-- out, nothing changed and db:migrate can be run again. One ALTER takes the
-- lock once. Existing rows keep NULL: quiet hours stay in UTC and
-- notifications in English until the candidate saves their preferences.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "notification_state"
  ADD COLUMN IF NOT EXISTS "time_zone" text,
  ADD COLUMN IF NOT EXISTS "locale" text;
