import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";

/** Deletes one of this person's chats with its messages and the feedback that copied its text; false if it isn't theirs. */
export async function deleteConversation(userId: string, id: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return false;
  const gone = await db.delete(schema.conversations).where(and(eq(schema.conversations.id, id), eq(schema.conversations.userId, userId))).returning({ id: schema.conversations.id });
  if (!gone.length) return false;
  await db.delete(schema.replyFeedback).where(and(eq(schema.replyFeedback.conversationId, id), eq(schema.replyFeedback.userId, userId)));
  return true;
}
