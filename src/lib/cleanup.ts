import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Keep the free Neon database small: throwaway users (eval tokens, guests, baselines) and
 * everything they own are removed after a few days; old guardrail logs and spent OAuth codes go too.
 * Demo accounts and real sign-ups are never touched.
 */
export async function cleanupThrowaways(days = 3) {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const users = await db
    .delete(schema.users)
    .where(and(eq(schema.users.isEval, true), lt(schema.users.createdAt, cutoff)))
    .returning({ id: schema.users.id });
  await db.delete(schema.guardrailEvents).where(lt(schema.guardrailEvents.at, new Date(Date.now() - 30 * 86_400_000)));
  await db.delete(schema.oauthCodes).where(lt(schema.oauthCodes.expiresAt, new Date(Date.now() - 86_400_000)));
  await db.delete(schema.mcpReplies).where(lt(schema.mcpReplies.createdAt, new Date(Date.now() - 10 * 60_000))); // uncollected elicitation answers
  await db.delete(schema.toolCalls).where(lt(schema.toolCalls.at, new Date(Date.now() - 7 * 86_400_000))); // activity feed keeps 7 days
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  await db.delete(schema.confirmations).where(lt(schema.confirmations.expiresAt, cutoff)).catch(() => {}); // used ones are kept by orders' foreign key
  return { users_removed: users.length };
}
