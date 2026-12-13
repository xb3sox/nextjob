CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
ALTER TABLE "job_listing" ADD COLUMN "search_key" text;--> statement-breakpoint
-- Same text as computeJobSearchKey in the API: lower("title company location skills").
-- ASCII only: lower() of other letters depends on the database locale and may
-- differ from JS; those rows stay NULL (always a search candidate) until the
-- API rewrites them.
UPDATE "job_listing" SET "search_key" = k.key
FROM (
  SELECT "id", lower(
    "title" || ' ' || "company_name" || ' ' || "location_country" || ' ' ||
    coalesce((
      SELECT string_agg(skill, ' ' ORDER BY position)
      FROM jsonb_array_elements_text("required_skills") WITH ORDINALITY AS s(skill, position)
    ), '')
  ) AS key
  FROM "job_listing"
) AS k
WHERE k."id" = "job_listing"."id" AND k.key !~ '[^\x01-\x7F]';--> statement-breakpoint
CREATE INDEX "job_application_userId_status_idx" ON "job_application" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "job_application_userId_updatedAt_idx" ON "job_application" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "job_listing_status_posted_at_idx" ON "job_listing" USING btree ("status","posted_at");--> statement-breakpoint
CREATE INDEX "job_listing_search_key_trgm_idx" ON "job_listing" USING gin ("search_key" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "notification_state_digest_enabled_idx" ON "notification_state" USING btree ("user_id") WHERE "notification_state"."digest_enabled" = true;
