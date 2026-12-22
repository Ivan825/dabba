ALTER TABLE "cart_items" ADD COLUMN "for_members" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "household" jsonb DEFAULT '[]'::jsonb NOT NULL;