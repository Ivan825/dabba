CREATE TABLE "ui_translations" (
	"lang" text NOT NULL,
	"source_hash" text NOT NULL,
	"source" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ui_translations_lang_source_hash_pk" PRIMARY KEY("lang","source_hash")
);
--> statement-breakpoint
CREATE INDEX "ui_translations_created_idx" ON "ui_translations" USING btree ("created_at");