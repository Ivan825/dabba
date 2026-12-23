import { and, eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { newId } from "@/lib/ids";
import { CommerceError } from "./errors";
import type { Actor } from "./users";

/**
 * 👍/👎 on a Genie reply. Each rating keeps what the person asked, what Genie said, the tools and
 * checks that ran, and the person's rules at that moment, so a 👎 can be turned into an eval case
 * (scripts/feedback-to-evals.ts) instead of only a number on a dashboard.
 */
export type FeedbackInput = { helpful: boolean; note?: string; asked: string; reply: string; tools?: string[]; conversation_id?: string };

export async function recordFeedback(actor: Actor, input: FeedbackInput) {
  if (typeof input.helpful !== "boolean") throw new CommerceError("INVALID_INPUT", "helpful (true or false) is required.");
  if (!input.asked?.trim() || !input.reply?.trim()) throw new CommerceError("INVALID_INPUT", "asked and reply are required.");
  // A conversation id is kept only if it is this person's.
  let conversationId: string | null = null;
  if (input.conversation_id && /^[0-9a-f-]{36}$/i.test(input.conversation_id)) {
    const [c] = await db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(and(eq(schema.conversations.id, input.conversation_id), eq(schema.conversations.userId, actor.id)));
    conversationId = c?.id ?? null;
  }
  const [row] = await db
    .insert(schema.replyFeedback)
    .values({
      id: newId("fb"),
      userId: actor.id,
      conversationId,
      helpful: input.helpful,
      note: input.note?.trim().slice(0, 500) || null,
      asked: input.asked.trim().slice(0, 2000),
      reply: input.reply.trim().slice(0, 4000),
      tools: (input.tools ?? []).filter((t) => typeof t === "string").slice(0, 20).map((t) => t.slice(0, 60)),
      profile: { diet: actor.diet, allergens: actor.allergens, city: actor.address.city, budget: actor.defaultBudget },
    })
    .returning({ id: schema.replyFeedback.id });
  return { id: row.id, helpful: input.helpful };
}

/** Across everyone (no text): how many ratings, how many helpful, and what ran in the unhelpful turns. */
export async function feedbackStats(days = 30) {
  const rows = await db
    .select({ helpful: schema.replyFeedback.helpful, tools: schema.replyFeedback.tools, isEval: schema.users.isEval })
    .from(schema.replyFeedback)
    .innerJoin(schema.users, eq(schema.users.id, schema.replyFeedback.userId))
    .where(gte(schema.replyFeedback.createdAt, new Date(Date.now() - days * 86400_000)));
  const real = rows.filter((r) => !r.isEval);
  const down = real.filter((r) => !r.helpful);
  const counts = new Map<string, number>();
  for (const r of down) for (const t of new Set(r.tools)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return {
    ratings: real.length,
    helpful: real.length - down.length,
    helpful_rate: real.length ? Math.round(((real.length - down.length) / real.length) * 100) : null,
    in_unhelpful_turns: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([tool, n]) => ({ tool, turns: n })),
  };
}
