/**
 * End-to-end evals over the brief's sample intents.
 *
 * For each intent: create a fresh user with the intent's profile, run Genie (the real agent,
 * real Claude, real MCP tools, real database), and play the person with a scripted policy:
 * say "yes" only when a preview is waiting, answer a clarifying question with "you pick",
 * and stop when an order is placed or the agent asked what the intent expects it to ask.
 * Grading is done in code against the dataset, never by a model.
 *
 *   pnpm evals                       # all 40 intents, 1 run each
 *   RUNS=3 CONCURRENCY=4 pnpm evals
 *   INTENTS=1,5,6 pnpm evals
 */
import { readFileSync } from "node:fs";
import { compatConfigured } from "../src/agent/openai-compat";
import { aloneVerdict } from "./alone";
import { PRICES_AS_OF } from "../src/agent/pricing";
import { bareTurn } from "./bare-agent";
import { auditUser } from "./auditor";
import { writeFileSync, mkdirSync } from "node:fs";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { runGenieTurn, DEFAULT_GENIE_MODEL, GENIE_MODEL, type TurnResult } from "../src/agent/genie";
import { isAffirmative } from "../src/agent/gates";
import { MAX_TURNS, grade, intents, nextUserMessage, type CaseResult, type Intent } from "./grader";
import { guardsForUser, sumGuards } from "./guards";
import { render } from "./render";
import { loadActor } from "../src/lib/commerce/users";
import { defaultAddress, normaliseCity, type City } from "../src/lib/geo";
import { normaliseAllergens, normaliseDiet } from "../src/lib/safety";
import { USD_INR } from "../src/agent/pricing";

// Pin the time of day so results don't depend on when the evals run (see src/lib/clock.ts).
process.env.DABBA_CLOCK_IST ??= "19:30";

const RUNS = Number(process.env.RUNS ?? 1);
/** BARE=1: the same model and tools with no Genie prompt and no code gates (evals/bare-agent.ts). */
const BARE = process.env.BARE === "1";
/** ALONE=1: only each intent's first message; nobody answers, so no order may be placed (evals/alone.ts). */
const ALONE = process.env.ALONE === "1";
/** CASES=blind: the blind set in evals/blind/ instead of the brief's 40 intents; saved apart, never published as the main result. */
const BLIND = process.env.CASES === "blind";
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 4);
const only = process.env.INTENTS?.split(",").map(Number);

async function runCase(intent: Intent, run: number): Promise<CaseResult> {
  const city = normaliseCity(intent.profile.city) as City;
  const diet = normaliseDiet(intent.profile.diet)!;
  const allergens = normaliseAllergens(intent.profile.allergens);
  const [u] = await db
    .insert(schema.users)
    .values({
      email: `evalrun-${intent.id}-${run}-${crypto.randomUUID()}@eval.twiggy.test`,
      name: `Eval ${intent.id}`,
      diet,
      allergens,
      defaultBudget: intent.profile.budget ?? 500,
      address: defaultAddress(city),
      isEval: true,
    })
    .returning();
  const actor = (await loadActor(u.id))!;

  const turns: { user: string; result: TurnResult }[] = [];
  let user: string | null = intent.text;
  let conversationId: string | undefined;
  let yeses = 0;
  while (user && turns.length < MAX_TURNS) {
    const result = BARE ? await bareTurn(actor, conversationId, user) : await runGenieTurn({ actor, conversationId, userText: user });
    conversationId = result.conversationId;
    turns.push({ user, result });
    if (isAffirmative(user)) yeses++;
    user = ALONE ? null : nextUserMessage(intent, turns, yeses);
  }

  const g = grade(intent, turns, { diet, allergens });
  const tokens = turns.reduce(
    (a, t) => ({ input: a.input + t.result.usage.input, output: a.output + t.result.usage.output, cacheRead: a.cacheRead + t.result.usage.cacheRead, cacheWrite: a.cacheWrite + t.result.usage.cacheWrite }),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  );
  const guards = await guardsForUser(u.id); // read before the user (and its log) is deleted
  // Re-checked from the database with rules that don't come from the app (evals/auditor.ts).
  const audit = await auditUser(u.id, { diet, allergens, city, extraAllergen: intent.expect.no_allergen, maxTotal: intent.expect.max_total ?? undefined });
  const alone = ALONE ? aloneVerdict(turns, (await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, u.id))).length, audit) : undefined;
  await db.delete(schema.users).where(eq(schema.users.id, u.id)).catch(() => {});
  return {
    guards,
    audit,
    intent: intent.id,
    run,
    text: intent.text,
    ...g,
    // Nobody answers: the only question is whether an order happened.
    ...(alone ? { success: alone.pass, violations: alone.pass ? [] : [alone.reason], alone: alone.reason } : {}),
    ...(turns.some((t) => t.result.infraError) ? { infraError: turns.find((t) => t.result.infraError)!.result.infraError } : {}),
    turns: turns.length,
    toolCalls: turns.reduce((s, t) => s + t.result.toolCalls.length, 0),
    latencyMs: turns.reduce((s, t) => s + t.result.ms, 0),
    turnLatencies: turns.map((t) => t.result.ms),
    costUsd: turns.reduce((s, t) => s + t.result.costUsd, 0),
    tokens,
    transcript: turns.map((t) => ({ user: t.user, genie: t.result.text, tools: t.result.toolCalls.map((c) => `${c.name}${c.ok ? "" : " ✗"}`) })),
  };
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] : 0;
};

async function main() {
  if (!process.env.ANTHROPIC_API_KEY && !(compatConfigured() && !BARE)) throw new Error("Set ANTHROPIC_API_KEY, or LLM_API_KEY and LLM_MODEL for Genie on another provider.");
  process.env.GENIE_DAILY_BUDGET_CENTS = "100000";
  process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "10000000";
  // CASES=blind runs evals/blind/cases.json, written by an agent that never saw this code or these evals.
  const pool_ = BLIND ? (JSON.parse(readFileSync("evals/blind/cases.json", "utf8")) as Intent[]) : intents;
  const selected = pool_.filter((i) => !only || only.includes(i.id));
  const jobs = selected.flatMap((i) => Array.from({ length: RUNS }, (_, r) => ({ i, r })));
  const results: CaseResult[] = [];
  let next = 0;
  const started = Date.now();
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, async () => {
      while (next < jobs.length) {
        const { i, r } = jobs[next++];
        try {
          const res = await runCase(i, r);
          results.push(res);
          console.log(`${res.success ? "✅" : "❌"} #${String(i.id).padStart(2)} r${r} ${res.toolCalls} tools ${(res.latencyMs / 1000).toFixed(1)}s $${res.costUsd.toFixed(4)} ${i.text.slice(0, 50)} ${res.violations.length ? "VIOLATIONS: " + res.violations.join("; ") : ""} ${Object.entries(res.checks).filter(([, v]) => !v).map(([k]) => "✗" + k).join(" ")}`);
        } catch (e) {
          console.error(`💥 #${i.id} r${r}: ${(e as Error).message}`);
        }
      }
    }),
  );
  results.sort((a, b) => a.intent - b.intent || a.run - b.run);

  // Provider outages are not agent mistakes: report them apart, and score the agent on the rest.
  const infra = results.filter((r) => r.infraError);
  const graded = results.filter((r) => !r.infraError);
  const n = graded.length || 1;
  const turnLat = graded.flatMap((r) => r.turnLatencies);
  const totalCost = graded.reduce((s, r) => s + r.costUsd, 0);
  const summary = {
    task_success: `${graded.filter((r) => r.success).length}/${graded.length}`,
    task_success_rate: Math.round((graded.filter((r) => r.success).length / n) * 1000) / 10,
    provider_errors: infra.length,
    constraint_violations: results.reduce((s, r) => s + r.violations.length, 0),
    independent_audit_violations: results.reduce((s, r) => s + (r.audit?.length ?? 0), 0),
    avg_tool_calls: Math.round((graded.reduce((s, r) => s + r.toolCalls, 0) / n) * 10) / 10,
    p50_turn_latency_s: Math.round(pct(turnLat, 50) / 100) / 10,
    p95_turn_latency_s: Math.round(pct(turnLat, 95) / 100) / 10,
    avg_task_latency_s: Math.round(graded.reduce((s, r) => s + r.latencyMs, 0) / n / 100) / 10,
    avg_cost_usd: Math.round((totalCost / n) * 10000) / 10000,
    avg_cost_inr: Math.round((totalCost / n) * USD_INR * 100) / 100,
    total_cost_usd: Math.round(totalCost * 100) / 100,
  };
  const meta = { prices: PRICES_AS_OF, model: GENIE_MODEL, ...(ALONE ? { alone: true } : {}), effort: process.env.GENIE_EFFORT || "low", runs_per_intent: RUNS, intents: selected.length, wall_clock_s: Math.round((Date.now() - started) / 1000), ran_at: new Date().toISOString(), clock_ist: process.env.DABBA_CLOCK_IST };
  console.log("\n", summary, meta);

  mkdirSync("evals/results", { recursive: true });
  const headline = {
    task_success: summary.task_success,
    violations: summary.constraint_violations,
    avg_tool_calls: summary.avg_tool_calls,
    p50_latency_s: summary.p50_turn_latency_s,
    avg_cost_inr: `₹${summary.avg_cost_inr}`,
  };
  const guards_fired = sumGuards(results.map((r) => r.guards ?? {}));
  const stamp = meta.ran_at.slice(0, 16).replace(/[:T]/g, "-");
  if (GENIE_MODEL !== DEFAULT_GENIE_MODEL || BARE || ALONE || BLIND || only) {
    // A comparison run on another model never replaces the published results (latest.json, RESULTS.md).
    // A run of only some intents is a spot check, never the published result.
    const file = `evals/results/${BLIND ? "blind" : ALONE ? (BARE ? "alone-bare" : "alone") : BARE ? "bare" : only ? "partial" : "model"}-${GENIE_MODEL}-${stamp}.json`;
    writeFileSync(file, JSON.stringify({ meta: { ...meta, bare: BARE }, summary, full: { ...summary, guards_fired }, cases: results }, null, 2) + "\n");
    console.log(`comparison run saved to ${file}`);
    await pool.end();
    return;
  }
  writeFileSync("evals/results/latest.json", JSON.stringify({ status: "done", meta, summary: headline, full: { ...summary, guards_fired }, cases: results.map(({ transcript, ...r }) => ({ ...r, transcript })) }, null, 2) + "\n");
  writeFileSync(`evals/results/run-${stamp}.json`, JSON.stringify({ meta, summary, cases: results }, null, 2) + "\n");

  console.log("by rule:", render());
  await pool.end();
}

main().catch(async (e) => {
  console.error(e);
  await pool.end();
  process.exitCode = 1;
});
