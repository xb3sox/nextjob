-- Online rollout (hand-edited), as 0024/0025: since PostgreSQL 11 a
-- constant default is stored in the catalog, so existing rows are not
-- rewritten; the brief ACCESS EXCLUSIVE lock is bounded by lock_timeout
-- (the migration runs in one transaction and can be run again). Existing
-- candidates get email off: the digest email is opt-in.
SET LOCAL lock_timeout = '5s';--> statement-breakpoint
ALTER TABLE "notification_state"
  ADD COLUMN IF NOT EXISTS "email_enabled" boolean DEFAULT false NOT NULL;
