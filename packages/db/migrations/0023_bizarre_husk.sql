ALTER TABLE "submission_receipt" ADD COLUMN "hash_algorithm" text DEFAULT 'sha256' NOT NULL;--> statement-breakpoint
ALTER TABLE "submission_receipt" ADD COLUMN "key_id" text;