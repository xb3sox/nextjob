-- Online rollout (hand-edited). drizzle runs migrations inside a
-- transaction, where CREATE INDEX CONCURRENTLY is not allowed, so a plain
-- build below locks writes on each table while it runs. On a large
-- production table, first build the same indexes by hand with
-- CREATE INDEX CONCURRENTLY IF NOT EXISTS <same name> ON ... (and
-- CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS "match_evaluation_user_job_unique"
-- ON "match_evaluation" ("user_id","job_id")); every build here is
-- IF NOT EXISTS and becomes a no-op, and the constraint attaches the
-- prebuilt unique index without rebuilding it.
-- An interrupted CONCURRENTLY build leaves an INVALID index behind, which
-- IF NOT EXISTS would then skip. The preflight below stops the migration
-- if any of these names is invalid (or the unique one is not unique);
-- recover with DROP INDEX CONCURRENTLY "<name>" and build it again.
DO $$ DECLARE problems text; BEGIN SELECT string_agg(c.relname, ', ') INTO problems FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relname IN ('approval_checkpoint_applicationId_idx', 'career_claim_evidenceId_idx', 'interview_session_applicationId_idx', 'job_application_jobId_idx', 'job_application_company_tokens_idx', 'job_application_role_title_tokens_idx', 'job_application_documentId_idx', 'job_listing_sourceId_idx', 'referral_request_applicationId_idx', 'saved_job_jobId_idx', 'submission_receipt_userId_idx', 'tailored_document_jobId_idx', 'match_evaluation_user_job_unique') AND (NOT i.indisvalid OR (c.relname = 'match_evaluation_user_job_unique' AND NOT i.indisunique)); IF problems IS NOT NULL THEN RAISE EXCEPTION 'Migration 0021: invalid or non-unique prebuilt index(es): %. DROP INDEX CONCURRENTLY each and rebuild it before migrating.', problems; END IF; END $$;--> statement-breakpoint
ALTER TABLE "job_application" ADD COLUMN "company_tokens" text[];--> statement-breakpoint
ALTER TABLE "job_application" ADD COLUMN "role_title_tokens" text[];--> statement-breakpoint
-- Hand-added: rows that already carry the JavaScript-normalized match keys
-- (written since M1a) get their words now, split exactly as `toMatchTokens`
-- splits: on literal ASCII whitespace, "." and "-", deduplicated, empty
-- words dropped. Literal characters only, so the database locale cannot
-- change the result. Rows without keys stay NULL for the daily backfill.
UPDATE "job_application" SET "company_tokens" = ARRAY(SELECT DISTINCT w FROM unnest(regexp_split_to_array("source_snapshot"->>'companyKey', '[ \t\n\v\f\r.-]+')) AS w WHERE w <> ''), "role_title_tokens" = ARRAY(SELECT DISTINCT w FROM unnest(regexp_split_to_array("source_snapshot"->>'roleTitleKey', '[ \t\n\v\f\r.-]+')) AS w WHERE w <> '') WHERE "source_snapshot" ? 'companyKey' AND "source_snapshot" ? 'roleTitleKey';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "approval_checkpoint_applicationId_idx" ON "approval_checkpoint" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "career_claim_evidenceId_idx" ON "career_claim" USING btree ("evidence_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "interview_session_applicationId_idx" ON "interview_session" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_application_jobId_idx" ON "job_application" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_application_company_tokens_idx" ON "job_application" USING gin ("company_tokens");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_application_role_title_tokens_idx" ON "job_application" USING gin ("role_title_tokens");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_application_documentId_idx" ON "job_application" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "job_listing_sourceId_idx" ON "job_listing" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "referral_request_applicationId_idx" ON "referral_request" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_job_jobId_idx" ON "saved_job" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "submission_receipt_userId_idx" ON "submission_receipt" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tailored_document_jobId_idx" ON "tailored_document" USING btree ("job_id");--> statement-breakpoint
-- Hand-added preflight: no code has ever written match_evaluation, so it
-- should be empty. If it is not and holds duplicates, stop with a clear
-- message instead of deleting anyone's rows.
DO $$ BEGIN IF EXISTS (SELECT 1 FROM "match_evaluation" GROUP BY "user_id", "job_id" HAVING count(*) > 1) THEN RAISE EXCEPTION 'match_evaluation has duplicate (user_id, job_id) rows; resolve them before applying migration 0021'; END IF; END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "match_evaluation_user_job_unique" ON "match_evaluation" USING btree ("user_id","job_id");--> statement-breakpoint
ALTER TABLE "match_evaluation" ADD CONSTRAINT "match_evaluation_user_job_unique" UNIQUE USING INDEX "match_evaluation_user_job_unique";
