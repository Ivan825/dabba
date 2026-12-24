ALTER TABLE "sold_out" ADD COLUMN IF NOT EXISTS "sandbox" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sold_out" DROP CONSTRAINT IF EXISTS "sold_out_pkey";--> statement-breakpoint
ALTER TABLE "sold_out" ADD CONSTRAINT "sold_out_dish_id_sandbox_pk" PRIMARY KEY("dish_id","sandbox");
