import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

// A fake model that follows a script: on "one please" it adds and previews; on "yes" it places;
// on anything else it tries to cancel the latest order.
let dishId = "";
let orderId = "";
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  dishId = [...cat.restaurants.values()]
    .filter((r) => r.city === "Bengaluru" && r.isOpen)
    .flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? [])
    .find((d) => dishViolations(d, { diet: "veg", allergens: ["peanut"] }).length === 0 && d.price < 250 && d.spiceLevel >= 4 && d.prepMinutes <= 15)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string; content: string | null }[];
      const lastUser = msgs.map((m) => m.role).lastIndexOf("user");
      const said = String(msgs[lastUser].content ?? "").toLowerCase();
      const toolsSince = msgs.slice(lastUser).filter((m) => m.role === "tool").length;
      const call = (name: string, args: unknown) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${msgs.length}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
      let message: unknown = { role: "assistant", content: "Okay." };
      if (toolsSince === 0) {
        if (said.includes("one please")) message = call("add_to_cart", { dish_id: dishId });
        else if (said === "yes") message = call("place_order", { confirmation_id: msgs.map((m) => String(m.content ?? "").match(/"confirmation_id":"(cnf_[^"]+)"/)?.[1]).filter(Boolean).pop() });
        else message = call("cancel_order", { order_id: orderId });
      } else if (toolsSince === 1 && said.includes("one please")) message = call("preview_order", {});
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

async function person() {
  const [u] = await db.insert(schema.users).values({ email: `cr-${crypto.randomUUID()}@test.local`, name: "C", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  return (await loadActor(u.id))!;
}

describe("cancelling needs the person's words", () => {
  it("the model can't cancel on its own; 'cancel my order' does", async () => {
    const actor = await person();
    await addToCart(actor, { dish_id: dishId });
    const p = await previewOrder(actor);
    orderId = (await placeOrder(actor, { confirmation_id: p.confirmation_id, acknowledgements: p.required_acknowledgements }) as { order_id: string }).order_id;
    const { runGenieTurn } = await import("@/agent/genie");
    const t1 = await runGenieTurn({ actor, userText: "how long will it take" });
    expect(t1.toolCalls.find((c) => c.name === "cancel_order")!.ok).toBe(false);
    expect((await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)))[0].status).not.toBe("CANCELLED");
    const t2 = await runGenieTurn({ actor, conversationId: t1.conversationId, userText: "cancel my order" });
    expect(t2.toolCalls.find((c) => c.name === "cancel_order")!.ok).toBe(true);
  }, 90_000);
});

describe("an order's limits end with it", () => {
  it("after placing, price, time and spice reset; the allergy stays", async () => {
    const actor = await person();
    const { runGenieTurn } = await import("@/agent/genie");
    const t1 = await runGenieTurn({ actor, userText: "something spicy under ₹300 in 45 minutes, no peanuts, one please" });
    const [before] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, t1.conversationId));
    expect(before.limits).toMatchObject({ maxTotal: 300, maxEtaMinutes: 45, minSpice: 4, avoidAllergens: ["peanut"] });
    const t2 = await runGenieTurn({ actor, conversationId: t1.conversationId, userText: "yes" });
    expect(t2.placedOrderId).toBeDefined();
    const [after] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, t1.conversationId));
    expect(after.limits).toEqual({ avoidAllergens: ["peanut"] });
  }, 90_000);
});
