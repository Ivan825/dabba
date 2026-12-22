ALTER TABLE "confirmations" ADD COLUMN "step_up_hash" text;--> statement-breakpoint
ALTER TABLE "confirmations" ADD COLUMN "step_up_at" timestamp with time zone;