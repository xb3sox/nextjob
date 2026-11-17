ALTER TABLE "submission_receipt" ADD COLUMN "hash_algorithm" text DEFAULT 'sha256' NOT NULL;--> statement-breakpoint
ALTER TABLE "submission_receipt" ADD COLUMN "key_id" text;--> statement-breakpoint
ALTER TABLE "submission_receipt" ADD COLUMN "confirmation_text" text;--> statement-breakpoint
ALTER TABLE "submission_receipt" ADD COLUMN "submitted_url" text;--> statement-breakpoint
ALTER TABLE "submission_receipt" ADD CONSTRAINT "submission_receipt_hash_algorithm_check" CHECK ("submission_receipt"."hash_algorithm" in ('sha256', 'hmac-sha256'));