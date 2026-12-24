ALTER TABLE "confirmations" ADD COLUMN "promo_code" text;--> statement-breakpoint
ALTER TABLE "confirmations" ADD COLUMN "discount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "promo_code" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "discount" integer DEFAULT 0 NOT NULL;