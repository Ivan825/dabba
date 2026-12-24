import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

type M = { role: string; content: string | null };
let script: (said: string, toolsSince: number, sys: string, msgs: M[]) => unknown = () => ({ role: "assistant", content: "Okay." });
let a = "";
let b = "";
let model: Server;
const call = (name: string, args: unknown, n: number) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${n}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

beforeAll(async () => {
  const cat = await loadCatalogue();
  const r = [...cat.restaurants.values()].find((x) => x.city === "Bengaluru" && x.isOpen && (cat.dishesByRestaurant.get(x.id) ?? []).filter((d) => dishViolations(d, { diet: "veg", allergens: [] }).length === 0).length >= 2)!;
  [a, b] = cat.dishesByRestaurant.get(r.id)!.filter((d) => dishViolations(d, { diet: "veg", allergens: [] }).length === 0).map((d) => d.id);
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as M[];
      const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
      const message = script(String(msgs[lastUser].content ?? "").toLowerCase(), msgs.slice(lastUser).filter((m) => m.role === "tool").length, String(msgs[0].content), msgs) as { tool_calls?: unknown; finish?: string };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: message.finish ?? (message.tool_calls ? "tool_calls" : "stop") }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r()));
  Object.assign(process.env, { GENIE_PROVIDER: "compat", LLM_BASE_URL: `http://127.0.0.1:${(model.address() as AddressInfo).port}`, LLM_API_KEY: "k", LLM_MODEL: "fake", GENIE_SITE_DAILY_BUDGET_CENTS: "100000000", GENIE_DAILY_BUDGET_CENTS: "100000000" });
});
afterAll(async () => {
  model?.close();
  delete process.env.GENIE_PROVIDER;
  await pool.end();
});

async function person(cart: string[] = []) {
  const [u] = await db.insert(schema.users).values({ email: `tc-${crypto.randomUUID()}@test.local`, name: "T", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const actor = (await loadActor(u.id))!;
  for (const d of cart) await addToCart(actor, { dish_id: d });
  const items = async () => (await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id))).map((i) => i.dishId);
  return { actor, items };
}
const turn = async (actor: Awaited<ReturnType<typeof person>>["actor"], text: string) => (await import("@/agent/genie")).runGenieTurn({ actor, userText: text });

describe("turn control in code", () => {
  it("'I'm hungry': nothing is added, whatever the model tries", async () => {
    script = (_s, n, _sys, m) => (n === 0 ? call("add_to_cart", { dish_id: a }, m.length) : { role: "assistant", content: "What are you in the mood for?" });
    const { actor, items } = await person();
    const r = await turn(actor, "I'm hungry");
    expect(r.toolCalls[0].ok).toBe(false);
    expect(await items()).toEqual([]);
  }, 60_000);

  it("'remove it' with two dishes: the model can't guess which", async () => {
    script = (_s, n, _sys, m) => (n === 0 ? call("add_to_cart", { dish_id: a, quantity: 0, mode: "set" }, m.length) : { role: "assistant", content: "Which one?" });
    const { actor, items } = await person([a, b]);
    const r = await turn(actor, "remove it");
    expect((r.toolCalls[0].result as { message: string }).message).toMatch(/didn't say which one/);
    expect((await items()).sort()).toEqual([a, b].sort());
  }, 60_000);

  it("gave up after finding dishes: one nudge, and the second try adds", async () => {
    script = (_s, n, sys, m) => {
      if (n === 0) return call("search_restaurants", { query: "paneer" }, m.length);
      if (/neither added one nor asked/.test(sys) && n === 1) return call("add_to_cart", { dish_id: a }, m.length);
      return { role: "assistant", content: n >= 2 ? "Added." : "There are some paneer dishes." };
    };
    const { actor, items } = await person();
    await turn(actor, "order a paneer dish for me");
    expect(await items()).toEqual([a]);
  }, 60_000);

  it("a reply cut off at the length limit is finished once", async () => {
    script = (_s, _n, sys) => (/cut off/.test(sys) ? { role: "assistant", content: " That's all." } : { role: "assistant", content: "Here are three options and", finish: "length" });
    const { actor } = await person();
    const r = await turn(actor, "paneer under 300");
    expect(r.text).toContain("That's all.");
  }, 60_000);

  it("the turn's trace lists the model calls, the tool calls and the guards that fired", async () => {
    script = (_s, n, _sys, m) => (n === 0 ? call("add_to_cart", { dish_id: a }, m.length) : { role: "assistant", content: "What would you like?" });
    const { actor } = await person();
    let trace: { kind: string; name?: string; code?: string; provider?: string }[] = [];
    await (await import("@/agent/genie")).runGenieTurn({ actor, userText: "I'm hungry", emit: (e) => e.type === "done" && (trace = (e.trace ?? []) as typeof trace) });
    expect(trace.filter((t) => t.kind === "model").length).toBeGreaterThanOrEqual(2);
    expect(trace.find((t) => t.kind === "model")!.provider).toBe("other");
    expect(trace.some((t) => t.kind === "tool" && t.name === "add_to_cart")).toBe(true);
    expect(trace.some((t) => t.kind === "guard" && t.code === "GENIE_OPEN_ENDED_BLOCKED")).toBe(true);
  }, 60_000);

  it("a bare 'no' to Genie's allergy question settles it, so Genie stops asking", async () => {
    script = () => ({ role: "assistant", content: "Before I add anything: do you have any food allergies?" });
    const [u] = await db.insert(schema.users).values({ email: `ask-${crypto.randomUUID()}@test.local`, name: "A", diet: "veg", allergens: [], allergiesConfirmed: false, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const { runGenieTurn } = await import("@/agent/genie");
    const t1 = await runGenieTurn({ actor, userText: "a dosa please" });
    expect((await db.select().from(schema.users).where(eq(schema.users.id, u.id)))[0].allergiesConfirmed).toBe(false);
    await runGenieTurn({ actor: (await loadActor(u.id))!, conversationId: t1.conversationId, userText: "no" });
    expect((await db.select().from(schema.users).where(eq(schema.users.id, u.id)))[0].allergiesConfirmed).toBe(true);
  }, 60_000);
});

