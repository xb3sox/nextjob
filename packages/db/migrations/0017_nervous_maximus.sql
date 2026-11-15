CREATE TABLE "privacy_consent" (
	"user_id" text PRIMARY KEY NOT NULL,
	"data_processing_consent" boolean DEFAULT true NOT NULL,
	"ai_analysis_consent" boolean DEFAULT true NOT NULL,
	"auto_apply_consent" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "privacy_consent" ADD CONSTRAINT "privacy_consent_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;