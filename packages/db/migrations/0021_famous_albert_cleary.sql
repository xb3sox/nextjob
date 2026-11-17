ALTER TABLE "job_application" ADD COLUMN "company_tokens" text[];--> statement-breakpoint
ALTER TABLE "job_application" ADD COLUMN "role_title_tokens" text[];--> statement-breakpoint
-- Hand-added: rows that already carry the JavaScript-normalized match keys
-- (written since M1a) get their words now, split exactly as `toMatchTokens`
-- splits: on literal ASCII whitespace, "." and "-", deduplicated, empty
-- words dropped. Literal characters only, so the database locale cannot
-- change the result. Rows without keys stay NULL for the daily backfill.
UPDATE "job_application" SET "company_tokens" = ARRAY(SELECT DISTINCT w FROM unnest(regexp_split_to_array("source_snapshot"->>'companyKey', '[ \t\n\v\f\r.-]+')) AS w WHERE w <> ''), "role_title_tokens" = ARRAY(SELECT DISTINCT w FROM unnest(regexp_split_to_array("source_snapshot"->>'roleTitleKey', '[ \t\n\v\f\r.-]+')) AS w WHERE w <> '') WHERE "source_snapshot" ? 'companyKey' AND "source_snapshot" ? 'roleTitleKey';--> statement-breakpoint
CREATE INDEX "approval_checkpoint_applicationId_idx" ON "approval_checkpoint" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "career_claim_evidenceId_idx" ON "career_claim" USING btree ("evidence_id");--> statement-breakpoint
CREATE INDEX "interview_session_applicationId_idx" ON "interview_session" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "job_application_jobId_idx" ON "job_application" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "job_application_company_tokens_idx" ON "job_application" USING gin ("company_tokens");--> statement-breakpoint
CREATE INDEX "job_application_role_title_tokens_idx" ON "job_application" USING gin ("role_title_tokens");--> statement-breakpoint
CREATE INDEX "job_application_documentId_idx" ON "job_application" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "job_listing_sourceId_idx" ON "job_listing" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "referral_request_applicationId_idx" ON "referral_request" USING btree ("application_id");--> statement-breakpoint
CREATE INDEX "saved_job_jobId_idx" ON "saved_job" USING btree ("job_id");--> statement-breakpoint
CREATE INDEX "submission_receipt_userId_idx" ON "submission_receipt" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "tailored_document_jobId_idx" ON "tailored_document" USING btree ("job_id");--> statement-breakpoint
ALTER TABLE "match_evaluation" ADD CONSTRAINT "match_evaluation_user_job_unique" UNIQUE("user_id","job_id");