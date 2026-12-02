CREATE TABLE "job_board_refresh" (
	"id" text PRIMARY KEY NOT NULL,
	"board_key" text NOT NULL,
	"day" text NOT NULL,
	"lease_until" timestamp,
	"completed_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "seniority_level" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "seniority_level" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "role_family" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "role_family" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "salary_currency" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "salary_currency" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "visa_sponsorship" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "visa_sponsorship" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "posted_at" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "job_listing" ALTER COLUMN "posted_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "job_listing" ADD COLUMN "allowed_countries" jsonb;--> statement-breakpoint
ALTER TABLE "job_listing" ADD COLUMN "feed_board" text;--> statement-breakpoint
ALTER TABLE "job_listing" ADD COLUMN "last_verified_at" timestamp;--> statement-breakpoint
ALTER TABLE "job_listing" ADD COLUMN "posting_flags" jsonb;