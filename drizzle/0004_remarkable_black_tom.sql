-- Earlier rows stored only the content (as jsonb, which reorders keys) and cannot be replayed exactly.
DELETE FROM "conversation_messages";--> statement-breakpoint
UPDATE "conversations" SET "pending" = NULL;--> statement-breakpoint
ALTER TABLE "conversation_messages" ALTER COLUMN "content" SET DATA TYPE text;