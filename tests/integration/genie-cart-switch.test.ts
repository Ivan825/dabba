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

// A fake model that always moves to another restaurant: `mode` "flag" sends replace_cart: true;
// "empty" first sets the cart's dish to 0, then adds the other restaurant's dish.
let here = "";
let there = "";
let mode: "flag" | "empty" = "flag";
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  const safe = [...cat.restaurants.values()].filter((r) => r.city === "Bengaluru" && r.isOpen).flatMap((r) => (cat.dishesByRestaurant.get(r.id) ?? []).filter((d) => dishViolations(d, { diet: "veg", allergens: [] }).length === 0));
  here = safe[0].id;
  there = safe.find((d) => d.restaurantId !== safe[0].restaurantId)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const call = (args: unknown) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${msgs.length}`, type: "function", function: { name: "add_to_cart", arguments: JSON.stringify(args) } }] });
      let message: unknown = { role: "assistant", content: "Okay." };
      if (mode === "flag" && toolsSince === 0) message = call({ dish_id: there, quantity: 1, replace_cart: true });
      if (mode === "empty" && toolsSince === 0) message = call({ dish_id: here, quantity: 0, mode: "set" });
      if (mode === "empty" && toolsSince === 1) message = call({ dish_id: there, quantity: 1 });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: (message as { tool_calls?: unknown }).tool_calls ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
    });
  });
  await new Promise<void>((r) => model.listen(0, "127.0.0.1", () => r()));
  process.env.GENIE_PROVIDER = "compat";
  process.env.LLM_BASE_URL = `http://127.0.0.1:${(model.address() as AddressInfo).port}`;
  process.env.LLM_API_KEY = "test-key";
  process.env.LLM_MODEL = "fake";
  process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
  process.env.GENIE_DAILY_BUDGET_CENTS = "100000000";
});
afterAll(async () => {
  model?.close();
  delete process.env.GENIE_PROVIDER;
  await pool.end();
});

async function turn(text: string, m: "flag" | "empty") {
  mode = m;
  const { runGenieTurn } = await import("@/agent/genie");
  const [u] = await db.insert(schema.users).values({ email: `sw-${crypto.randomUUID()}@test.local`, name: "S", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const actor = (await loadActor(u.id))!;
  await addToCart(actor, { dish_id: here, quantity: 1 });
  const r = await runGenieTurn({ actor, userText: text });
  return { r, items: (await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id))).map((i) => i.dishId) };
}

describe("another restaurant's dish would replace the cart", () => {
  it("refused without the person's agreement, with replace_cart set", async () => {
    const { r, items } = await turn("add a biryani", "flag");
    expect(r.toolCalls.at(-1)!.ok).toBe(false);
    expect((r.toolCalls.at(-1)!.result as { message: string }).message).toMatch(/would replace them/);
    expect(items).toEqual([here]);
  }, 60_000);

  it("the model can't empty the cart line by line either: the removal and the add are both refused", async () => {
    const { r, items } = await turn("add a biryani", "empty");
    expect(r.toolCalls.filter((c) => c.name === "add_to_cart").map((c) => c.ok)).toEqual([false, false]);
    expect(items).toEqual([here]);
  }, 60_000);

  it("allowed when the person says so", async () => {
    expect((await turn("start a new cart with a biryani", "flag")).items).toEqual([there]);
  }, 60_000);
});
