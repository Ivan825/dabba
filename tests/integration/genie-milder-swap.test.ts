import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { dishCourse, loadCatalogue } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

// A fake model (OpenAI-compatible, on localhost): on "less spicy" it removes the cart's dish, then adds `next`.
let spicy = "";
let sameSpicy = "";
let milderHere = "";
let milderElsewhere = "";
let dessertHere = "";
let next = "";
let model: Server;
beforeAll(async () => {
  const cat = await loadCatalogue();
  const profile = { diet: "nonveg" as const, allergens: [] };
  const open = [...cat.restaurants.values()].filter((r) => r.city === "Bengaluru" && r.isOpen);
  // Mains only: a milder swap must keep the course (a dessert is refused for that, tested below).
  const cuisine = (id: string) => cat.restaurants.get(id)?.cuisine ?? "";
  const safeAll = (id: string) => (cat.dishesByRestaurant.get(id) ?? []).filter((d) => dishViolations(d, profile).length === 0);
  const safe = (id: string) => safeAll(id).filter((d) => dishCourse(d.name, cuisine(id)) === "main");
  const here = open.find((r) => {
    const ds = safe(r.id);
    return ds.filter((d) => d.spiceLevel === 4).length >= 2 && ds.some((d) => d.spiceLevel <= 2);
  })!;
  const fours = safe(here.id).filter((d) => d.spiceLevel === 4);
  [spicy, sameSpicy] = [fours[0].id, fours[1].id];
  milderHere = safe(here.id).find((d) => d.spiceLevel <= 2)!.id;
  milderElsewhere = open.filter((r) => r.id !== here.id).flatMap((r) => safe(r.id)).find((d) => d.spiceLevel <= 2)!.id;
  dessertHere =
    safeAll(here.id).find((d) => dishCourse(d.name, cuisine(here.id)) === "dessert" && d.spiceLevel < 4)?.id ??
    open.flatMap((r) => safeAll(r.id).filter((d) => dishCourse(d.name, cuisine(r.id)) === "dessert")).find((d) => d.spiceLevel < 4)!.id;
  model = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const msgs = JSON.parse(raw).messages as { role: string }[];
      const toolsSince = msgs.slice(msgs.map((m) => m.role).lastIndexOf("user")).filter((m) => m.role === "tool").length;
      const call = (args: unknown) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${msgs.length}`, type: "function", function: { name: "add_to_cart", arguments: JSON.stringify(args) } }] });
      const message = toolsSince === 0 ? call({ dish_id: spicy, quantity: 0, mode: "set" }) : toolsSince === 1 ? call({ dish_id: next, quantity: 1 }) : { role: "assistant", content: "Done." };
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message, finish_reason: "tool_calls" in message ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }));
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

async function swap(text: string, dishToAdd: string) {
  next = dishToAdd;
  const { runGenieTurn } = await import("@/agent/genie");
  const [u] = await db.insert(schema.users).values({ email: `milder-${crypto.randomUUID()}@test.local`, name: "M", diet: "nonveg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
  const actor = (await loadActor(u.id))!;
  await addToCart(actor, { dish_id: spicy, quantity: 1 });
  const r = await runGenieTurn({ actor, userText: text });
  const add = r.toolCalls.filter((c) => c.name === "add_to_cart").at(-1)!;
  return { add, items: (await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id))).map((i) => i.dishId) };
}

describe("swap it for something less spicy", () => {
  it("refuses a dish just as spicy", async () => {
    const { add, items } = await swap("swap it for something less spicy", sameSpicy);
    expect(add.ok).toBe(false);
    expect((add.result as { message: string }).message).toMatch(/less spicy than/);
    // The swap found no replacement, so the original dish is put back.
    expect(items).toEqual([spicy]);
  }, 60_000);

  it("refuses a milder dish from another restaurant when this one has a milder dish", async () => {
    const { add } = await swap("swap it for something less spicy", milderElsewhere);
    expect(add.ok).toBe(false);
    expect((add.result as { message: string }).message).toMatch(/didn't ask for another restaurant/);
  }, 60_000);

  it("refuses a dessert in place of a main, even a milder one", async () => {
    const { add, items } = await swap("swap it for something less spicy, any restaurant is fine", dessertHere);
    expect(add.ok).toBe(false);
    expect((add.result as { message: string }).message).toMatch(/same course/);
    expect(items).toEqual([spicy]);
  }, 60_000);

  it("allows a milder dish from the same restaurant, and from another when the person asks for one", async () => {
    expect((await swap("swap it for something less spicy", milderHere)).items).toEqual([milderHere]);
    expect((await swap("something less spicy, from another restaurant is fine", milderElsewhere)).items).toEqual([milderElsewhere]);
  }, 90_000);
});
