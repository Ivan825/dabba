CREATE TABLE "sold_out" (
	"dish_id" text PRIMARY KEY NOT NULL,
	"restaurant_id" text NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"by_user_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sold_out" ADD CONSTRAINT "sold_out_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sold_out_restaurant_idx" ON "sold_out" USING btree ("restaurant_id");