import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

// A fake model (OpenAI-compatible, on localhost) that always tries to add a dish, whatever was said.
let dishId = "";
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  dishId = [...cat.restaurants.values()]
    .filter((x) => x.city === "Bengaluru" && x.isOpen)
    .flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? [])
    .find((d) => d.vegType === "veg" && d.allergens.length === 0 && !/paneer|naan|puri|roti|kulcha|dosa|vada/i.test(d.name))!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw);
      const done = body.messages.some((m: { role: string }) => m.role === "tool");
      const message = done
        ? { role: "assistant", content: "Here you go." }
        : { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "add_to_cart", arguments: JSON.stringify({ dish_id: dishId, quantity: 1 }) } }] };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: done ? "stop" : "tool_calls" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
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

async function turn(text: string, inCart = 0) {
  const { runGenieTurn } = await import("@/agent/genie");
  const [u] = await db.insert(schema.users).values({ email: `browse-${crypto.randomUUID()}@test.local`, name: "B", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const actor = (await loadActor(u.id))!;
  if (inCart) await addToCart(actor, { dish_id: dishId, quantity: inCart });
  const r = await runGenieTurn({ actor, userText: text });
  const items = await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id));
  return { r, items };
}

describe("only looking: the model can't change the cart", () => {
  it("'just show me the options' — the model's add is refused and the cart stays empty", async () => {
    const { r, items } = await turn("just show me the options, don't add anything");
    const add = r.toolCalls.find((c) => c.name === "add_to_cart")!;
    expect(add.ok).toBe(false);
    expect((add.result as { error: string }).error).toBe("BROWSE_ONLY");
    expect(items).toEqual([]);
  }, 60_000);

  it("a message that asks to add still adds", async () => {
    const { r, items } = await turn("add one, please");
    expect(r.toolCalls.find((c) => c.name === "add_to_cart")!.ok).toBe(true);
    expect(items.length).toBe(1);
  }, 60_000);

  it("'how much if I double it?' is a question: the cart keeps what it had", async () => {
    const { r, items } = await turn("how much if I double it?", 2);
    expect((r.toolCalls.find((c) => c.name === "add_to_cart")!.result as { error: string }).error).toBe("BROWSE_ONLY");
    expect(items.map((i) => i.quantity)).toEqual([2]);
  }, 60_000);

  it("'halve it' sets the line to half of what is in the cart, whatever number the model sent", async () => {
    const { items } = await turn("halve it", 4);
    expect(items.map((i) => i.quantity)).toEqual([2]);
  }, 60_000);
});
