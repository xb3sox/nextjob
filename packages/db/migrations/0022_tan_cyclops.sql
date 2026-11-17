CREATE TABLE "rate_limit_counter" (
	"key" text NOT NULL,
	"window_start" timestamp NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"user_id" text,
	CONSTRAINT "rate_limit_counter_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
ALTER TABLE "rate_limit_counter" ADD CONSTRAINT "rate_limit_counter_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rate_limit_counter_window_start_idx" ON "rate_limit_counter" USING btree ("window_start");--> statement-breakpoint
CREATE INDEX "rate_limit_counter_user_id_idx" ON "rate_limit_counter" USING btree ("user_id");