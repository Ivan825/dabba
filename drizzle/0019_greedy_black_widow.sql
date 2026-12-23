CREATE TABLE "reply_feedback" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"conversation_id" uuid,
	"helpful" boolean NOT NULL,
	"note" text,
	"asked" text NOT NULL,
	"reply" text NOT NULL,
	"tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"profile" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reply_feedback" ADD CONSTRAINT "reply_feedback_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reply_feedback_user_idx" ON "reply_feedback" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reply_feedback_created_idx" ON "reply_feedback" USING btree ("created_at");