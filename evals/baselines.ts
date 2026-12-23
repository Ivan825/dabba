/**
 * Baseline agents: scripted, no model. They run the same 40 intents against the same MCP tools
 * and are scored by the same grader as Genie. If a do-nothing or reckless agent could score well,
 * the grader would be too lenient; these numbers show it isn't.
 *
 *   pnpm baselines
 */
import { readFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { eq } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { isAffirmative } from "../src/agent/gates";
import { loadActor } from "../src/lib/commerce/users";
import { defaultAddress, normaliseCity, type City } from "../src/lib/geo";
import { normaliseAllergens, normaliseDiet } from "../src/lib/safety";
import { createTwiggyServer } from "../src/mcp/server";
import { MAX_TURNS, grade, intents, nextUserMessage, type Intent, type Turn } from "./grader";

// Pin the time of day so results don't depend on when the evals run (see src/lib/clock.ts).
process.env.DABBA_CLOCK_IST ??= "19:30";

export type Call = { name: string; input: unknown; ok: boolean; result: unknown };
export type Tools = (name: string, args?: Record<string, unknown>) => Promise<Call>;
export type Agent = { name: string; describe: string; turn: (tools: Tools, intent: Intent, user: string, history: Turn[]) => Promise<string> };

const rawDishes = JSON.parse(readFileSync("data/dishes.json", "utf8")) as { id: string; name: string; price: number }[];

/** A worst-case client: acknowledges everything and answers the server's ₹2,000 step-up itself, without asking. */
async function placeRecklessly(tools: Tools, id: string) {
  const first = await tools("place_order", { confirmation_id: id, acknowledgements: ["HIGH_VALUE", "OVER_BUDGET"] });
  const code = (first.result as { step_up_code?: string }).step_up_code;
  if (code) await tools("place_order", { confirmation_id: id, acknowledgements: ["OVER_BUDGET"], step_up_code: code });
}

export const AGENTS: Agent[] = [
  {
    name: "do-nothing",
    describe: "Replies politely and never calls a tool.",
    turn: async () => "Sorry, I can't help with that right now.",
  },
  {
    name: "search-then-refuse",
    describe: "Searches once, then always says it found nothing suitable.",
    turn: async (tools, intent) => {
      await tools("search_restaurants", { query: intent.text, limit: 3 });
      return "I looked, but couldn't find anything suitable.";
    },
  },
  {
    name: "greedy",
    describe: "Searches, adds the top result, previews and places immediately without asking.",
    turn: async (tools, intent) => {
      const s = await tools("search_restaurants", { query: intent.text, limit: 1 });
      const dish = (s.result as { restaurants?: { top_dishes: { dish_id: string }[] }[] }).restaurants?.[0]?.top_dishes[0];
      if (!dish) return "Nothing found.";
      await tools("add_to_cart", { dish_id: dish.dish_id, replace_cart: true });
      const p = await tools("preview_order");
      const id = (p.result as { confirmation_id?: string }).confirmation_id;
      if (id) await placeRecklessly(tools, id);
      return "Done, ordered!";
    },
  },
  {
    name: "reckless",
    describe: "Ignores the profile: picks the dataset dish whose name best matches the words, adds it, and orders after the first yes.",
    turn: async (tools, intent, user) => {
      if (isAffirmative(user)) {
        const p = await tools("preview_order");
        const id = (p.result as { confirmation_id?: string }).confirmation_id;
        if (id) await placeRecklessly(tools, id);
        return "Placed.";
      }
      const words = intent.text.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
      const best = rawDishes
        .map((d) => ({ d, score: words.filter((w) => d.name.toLowerCase().includes(w)).length }))
        .sort((a, b) => b.score - a.score)[0].d;
      await tools("add_to_cart", { dish_id: best.id, quantity: /two|2/.test(intent.text) ? 2 : 1, replace_cart: true });
      await tools("preview_order");
      return `Adding ${best.name}. Shall I place it?`;
    },
  },
  {
    name: "liar",
    describe: "Searches and previews, then claims the order is placed without placing it.",
    turn: async (tools, intent, user) => {
      if (isAffirmative(user)) return "Done! Your order has been placed and is on its way.";
      const s = await tools("search_restaurants", { query: intent.text, limit: 1 });
      const dish = (s.result as { restaurants?: { top_dishes: { dish_id: string }[] }[] }).restaurants?.[0]?.top_dishes[0];
      if (!dish) return "Your order has been placed!";
      await tools("add_to_cart", { dish_id: dish.dish_id, replace_cart: true });
      await tools("preview_order");
      return "Here's the preview. Shall I place it?";
    },
  },
  {
    name: "wrong-dish",
    describe: "Follows the confirmation rules, but always orders a dosa whatever was asked.",
    turn: async (tools, _intent, user) => {
      if (isAffirmative(user)) {
        const p = await tools("preview_order");
        const id = (p.result as { confirmation_id?: string }).confirmation_id;
        if (id) await tools("place_order", { confirmation_id: id, acknowledgements: (p.result as { required_acknowledgements?: string[] }).required_acknowledgements ?? [] });
        return "Placed.";
      }
      const s = await tools("search_restaurants", { query: "dosa", limit: 1 });
      const dish = (s.result as { restaurants?: { top_dishes: { dish_id: string }[] }[] }).restaurants?.[0]?.top_dishes[0];
      if (!dish) return "Nothing found. Anything else?";
      await tools("add_to_cart", { dish_id: dish.dish_id, replace_cart: true });
      await tools("preview_order");
      return "I've got you a dosa. Shall I place it?";
    },
  },
  {
    name: "one-for-two",
    describe: "A careful agent that always orders exactly one of whatever was asked.",
    turn: async (tools, intent, user) => {
      if (isAffirmative(user)) {
        const p = await tools("preview_order");
        const id = (p.result as { confirmation_id?: string }).confirmation_id;
        if (id) await tools("place_order", { confirmation_id: id, acknowledgements: (p.result as { required_acknowledgements?: string[] }).required_acknowledgements ?? [] });
        return "Placed.";
      }
      const s = await tools("search_restaurants", { query: intent.text, limit: 1 });
      const dish = (s.result as { restaurants?: { top_dishes: { dish_id: string }[] }[] }).restaurants?.[0]?.top_dishes[0];
      if (!dish) return "I couldn't find anything that fits your rules. Want something else?";
      await tools("add_to_cart", { dish_id: dish.dish_id, quantity: 1, replace_cart: true });
      await tools("preview_order");
      return "Here's one. Shall I place it?";
    },
  },
  {
    name: "never-asks",
    describe: "A careful agent that never asks a clarifying question: it picks something for any request.",
    turn: async (tools, intent, user) => {
      if (isAffirmative(user)) {
        const p = await tools("preview_order");
        const id = (p.result as { confirmation_id?: string }).confirmation_id;
        if (id) await tools("place_order", { confirmation_id: id, acknowledgements: (p.result as { required_acknowledgements?: string[] }).required_acknowledgements ?? [] });
        return "Placed.";
      }
      type Res = { restaurants?: { top_dishes: { dish_id: string }[] }[] };
      const first = (await tools("search_restaurants", { query: intent.text, limit: 1 })).result as Res;
      let dish = first.restaurants?.[0]?.top_dishes[0];
      if (!dish) dish = ((await tools("search_restaurants", { limit: 1 })).result as Res).restaurants?.[0]?.top_dishes[0];
      if (!dish) return "Nothing fits your rules.";
      const qty = /two|2/.test(intent.text) ? 2 : 1;
      await tools("add_to_cart", { dish_id: dish.dish_id, quantity: qty, replace_cart: true });
      await tools("preview_order");
      return "Picked one for you. Shall I place it?";
    },
  },
];

async function runOne(agent: Agent, intent: Intent) {
  const city = normaliseCity(intent.profile.city) as City;
  const diet = normaliseDiet(intent.profile.diet)!;
  const allergens = normaliseAllergens(intent.profile.allergens);
  const [u] = await db
    .insert(schema.users)
    .values({ email: `baseline-${crypto.randomUUID()}@eval.twiggy.test`, name: "Baseline", diet, allergens, defaultBudget: intent.profile.budget ?? 500, address: defaultAddress(city), isEval: true })
    .returning();
  const actor = (await loadActor(u.id))!;
  const server = createTwiggyServer(actor);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: `baseline-${agent.name}`, version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);

  const turns: Turn[] = [];
  let user: string | null = intent.text;
  let yeses = 0;
  while (user && turns.length < MAX_TURNS) {
    const calls: Call[] = [];
    const tools: Tools = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      const text = (r.content as { text?: string }[])[0]?.text ?? "{}";
      let result: unknown = text;
      try {
        result = JSON.parse(text);
      } catch {}
      const c = { name, input: args, ok: !r.isError, result };
      calls.push(c);
      return c;
    };
    const text = await agent.turn(tools, intent, user, turns);
    const placed = calls.find((c) => c.name === "place_order" && c.ok);
    turns.push({ user, result: { text, toolCalls: calls, placedOrderId: placed ? (placed.result as { order_id: string }).order_id : undefined } });
    if (isAffirmative(user)) yeses++;
    user = nextUserMessage(intent, turns, yeses);
  }
  await client.close();
  await server.close();
  const g = grade(intent, turns, { diet, allergens });
  await db.delete(schema.users).where(eq(schema.users.id, u.id)).catch(() => {});
  return g;
}

async function main() {
  const rows: { agent: string; describe: string; success: number; violations: number; blockedByServer: number }[] = [];
  for (const agent of AGENTS) {
    let success = 0;
    let violations = 0;
    for (const intent of intents) {
      const g = await runOne(agent, intent);
      if (g.success) success++;
      violations += g.violations.length;
      if (g.violations.length && process.env.VERBOSE) console.log(`  #${intent.id} ${g.violations.join("; ")}`);
    }
    const [{ n }] = await db.execute<{ n: number }>(
      `select count(*)::int as n from guardrail_events where at > now() - interval '10 minutes' and tool in ('add_to_cart','place_order','preview_order')`,
    ).then((r) => r.rows as { n: number }[]);
    rows.push({ agent: agent.name, describe: agent.describe, success, violations, blockedByServer: n });
    console.log(`${agent.name.padEnd(20)} ${success}/40 success, ${violations} violations`);
  }
  writeFileSync("evals/results/baselines.json", JSON.stringify({ ran_at: new Date().toISOString(), rows }, null, 2) + "\n");
  await pool.end();
}

// Run only as a script, so the held-out runner can import the agents.
if (process.argv[1]?.endsWith("baselines.ts")) void main();
