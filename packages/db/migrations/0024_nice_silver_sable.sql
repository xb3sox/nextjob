-- Online rollout (hand-edited). Adding a nullable column without a default
-- only changes the catalog, but it takes a brief ACCESS EXCLUSIVE lock on
-- career_profile. lock_timeout makes the migration fail fast instead of
-- queueing behind a long-running transaction, where the queued lock would
-- block every later read and write of the table. The setting is local to
-- the migration transaction drizzle opens. If it times out, nothing has
-- changed: run db:migrate again when the long transaction has finished.
-- One ALTER takes the lock once for all four columns.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "career_profile"
  ADD COLUMN IF NOT EXISTS "phone" text,
  ADD COLUMN IF NOT EXISTS "linkedin_url" text,
  ADD COLUMN IF NOT EXISTS "github_url" text,
  ADD COLUMN IF NOT EXISTS "portfolio_url" text;
