CREATE TABLE "mcp_replies" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_tokens" ADD COLUMN "client_caps" jsonb;--> statement-breakpoint
ALTER TABLE "mcp_replies" ADD CONSTRAINT "mcp_replies_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mcp_replies_user_idx" ON "mcp_replies" USING btree ("user_id");