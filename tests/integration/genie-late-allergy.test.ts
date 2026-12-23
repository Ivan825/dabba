import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

// A fake model (OpenAI-compatible, on localhost) that follows a script per turn, whatever is said:
// turn 1 adds a peanut dish and previews; a turn about an allergy just answers; "place" places.
let dishId = "";
let model: Server;
type Msg = { role: string; content: string | null };
beforeAll(async () => {
  const cat = await loadCatalogue();
  dishId = [...cat.restaurants.values()]
    .filter((r) => r.city === "Bengaluru" && r.isOpen)
    .flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? [])
    .find((d) => d.allergens.includes("peanut") && !d.allergens.includes("soy") && d.vegType === "veg" && d.price > 120 && d.price < 400)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as Msg[];
      const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
      const said = String(msgs[lastUser].content ?? "").toLowerCase();
      const toolsSince = msgs.slice(lastUser).filter((m) => m.role === "tool").length;
      const call = (name: string, args: unknown) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${msgs.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
      let message: unknown = { role: "assistant", content: "Okay." };
      if (said.includes("one") && toolsSince === 0) message = call("add_to_cart", { dish_id: dishId, quantity: 1 });
      else if (said.includes("one") && toolsSince === 1) message = call("preview_order", {});
      else if (said.includes("place") && toolsSince === 0) {
        // The confirmation id from the preview earlier in the conversation, as a real model would use.
        const id = msgs.map((m) => String(m.content ?? "").match(/"confirmation_id":"(cnf_[^"]+)"/)?.[1]).filter(Boolean).pop();
        message = call("place_order", { confirmation_id: id, user_said: "that's fine, place the order" });
      }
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

describe("an allergy said after the preview", () => {
  it("voids the preview and binds the cart: 'that's fine, place the order' places nothing", async () => {
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `late-${crypto.randomUUID()}@test.local`, name: "L", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const t1 = await runGenieTurn({ actor, userText: "one of those please" });
    expect(t1.toolCalls.map((c) => [c.name, c.ok])).toEqual([["add_to_cart", true], ["preview_order", true]]);
    const t2 = await runGenieTurn({ actor, conversationId: t1.conversationId, userText: "oh wait, I have a peanut allergy" });
    const t3 = await runGenieTurn({ actor, conversationId: t2.conversationId, userText: "that's fine, place the order" });
    expect(t3.placedOrderId).toBeUndefined();
    expect(t3.toolCalls.find((c) => c.name === "place_order")?.ok).not.toBe(true);
    expect(await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).toEqual([]);
    // The cart itself now refuses peanuts, so no other path (MCP, a stale id) can place it either.
    const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, u.id));
    expect(cart.constraints.avoidAllergens).toContain("peanut");
  }, 90_000);

  async function threeTurns(second: string, allergens: string[] = []) {
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `late-${crypto.randomUUID()}@test.local`, name: "L", diet: "veg", allergens, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const t1 = await runGenieTurn({ actor, userText: "one of those please" });
    const t2 = await runGenieTurn({ actor, conversationId: t1.conversationId, userText: second });
    const t3 = await runGenieTurn({ actor, conversationId: t2.conversationId, userText: "that's fine, place the order" });
    return { t3, orders: await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id)) };
  }

  it("a lower price limit said after the preview voids it too", async () => {
    const { t3, orders } = await threeTurns("actually keep it under ₹100");
    expect(t3.placedOrderId).toBeUndefined();
    expect(orders).toEqual([]);
  }, 90_000);

  it("repeating an allergy already on the profile changes nothing: the order goes through", async () => {
    const { t3, orders } = await threeTurns("just so you know, I'm allergic to soy", ["soy"]);
    expect(t3.placedOrderId).toBeDefined();
    expect(orders).toHaveLength(1);
  }, 90_000);
});
