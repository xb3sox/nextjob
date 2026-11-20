CREATE TABLE "capture_claim" (
	"job_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"attempt" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit_counter" (
	"key" text NOT NULL,
	"window_start" timestamp NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"user_id" text,
	CONSTRAINT "rate_limit_counter_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
ALTER TABLE "capture_claim" ADD CONSTRAINT "capture_claim_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rate_limit_counter" ADD CONSTRAINT "rate_limit_counter_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "capture_claim_user_id_idx" ON "capture_claim" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "rate_limit_counter_window_start_idx" ON "rate_limit_counter" USING btree ("window_start");--> statement-breakpoint
CREATE INDEX "rate_limit_counter_user_id_idx" ON "rate_limit_counter" USING btree ("user_id");