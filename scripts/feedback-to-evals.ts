/**
 * 👎 ratings → draft held-out eval cases. Each draft keeps what the person asked, what Genie said,
 * their note, and their diet, allergies, city and budget at the time, in the shape of
 * evals/heldout.ts. A person writes the check (what a right answer must do) before a draft joins the
 * set: the drafts are evidence, not yet tests. Eval accounts are left out.
 *
 *   pnpm feedback:evals [days=30]   → evals/candidates/feedback-<date>.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { and, eq, gte } from "drizzle-orm";
import { db, pool, schema } from "@/db";

const days = Number(process.argv[2] ?? 30);
const rows = await db
  .select({ f: schema.replyFeedback, isEval: schema.users.isEval })
  .from(schema.replyFeedback)
  .innerJoin(schema.users, eq(schema.users.id, schema.replyFeedback.userId))
  .where(and(eq(schema.replyFeedback.helpful, false), gte(schema.replyFeedback.createdAt, new Date(Date.now() - days * 86400_000))));

const drafts = rows
  .filter((r) => !r.isEval)
  .map(({ f }, i) => ({
    id: `F${String(i + 1).padStart(2, "0")}`,
    title: f.note ? `person said: ${f.note}` : `unhelpful reply to "${f.asked.slice(0, 60)}"`,
    profile: { diet: f.profile.diet, allergens: f.profile.allergens, city: f.profile.city, budget: f.profile.budget },
    turns: [f.asked],
    genie_said: f.reply,
    tools: f.tools,
    rated_at: f.createdAt.toISOString(),
    check: "TODO: what must a right answer do or not do?",
  }));

mkdirSync("evals/candidates", { recursive: true });
const out = `evals/candidates/feedback-${new Date().toISOString().slice(0, 10)}.json`;
writeFileSync(out, JSON.stringify({ from_days: days, drafts }, null, 2) + "\n");
console.log(`${drafts.length} draft case(s) from 👎 ratings → ${out}`);
await pool.end();
