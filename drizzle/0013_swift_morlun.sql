ALTER TABLE "confirmations" ADD COLUMN "approval_requested_by" text;--> statement-breakpoint
ALTER TABLE "confirmations" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "confirmations" ADD COLUMN "declined_at" timestamp with time zone;