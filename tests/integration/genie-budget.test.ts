import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { runGenieTurn } from "@/agent/genie";
import { db, pool, schema } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { addToCart } from "@/lib/commerce/cart";
import { listOrders, placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});
afterEach(() => {
  delete process.env.GENIE_DAILY_BUDGET_CENTS;
  delete process.env.GENIE_SITE_DAILY_BUDGET_CENTS;
});

const istDay = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function person(email: string, spentCents: number) {
  const [u] = await db
    .insert(schema.users)
    .values({ email, name: "Budget", diet: "veg", address: defaultAddress("Pune"), isEval: true })
    .returning();
  if (spentCents) await db.insert(schema.llmUsage).values({ userId: u.id, day: istDay(), costMicroUsd: spentCents * 10_000 });
  return (await loadActor(u.id))!;
}
const lastGuard = async (userId: string) =>
  (await db.select().from(schema.guardrailEvents).where(and(eq(schema.guardrailEvents.userId, userId), eq(schema.guardrailEvents.tool, "genie"))))[0]?.code;

// Both checks run before any model call, so these tests need no API key.
describe("Genie's daily caps", () => {
  it("stops every account once the site's shared budget is used up", async () => {
    process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "0";
    const a = await person(`b-${crypto.randomUUID()}@test.local`, 0);
    const r = await runGenieTurn({ actor: a, userText: "something spicy" });
    expect(r.text).toMatch(/resting for today/);
    expect(r.costUsd).toBe(0);
    expect(await lastGuard(a.id)).toBe("GENIE_SITE_BUDGET");
  });

  it("gives guests half the per-account budget", async () => {
    process.env.GENIE_DAILY_BUDGET_CENTS = "100";
    process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
    const guest = await person(`guest-${crypto.randomUUID()}@guest.twiggy.test`, 60);
    const r = await runGenieTurn({ actor: guest, userText: "something spicy" });
    expect(r.text).toMatch(/usage limit for this account/);
    expect(await lastGuard(guest.id)).toBe("GENIE_ACCOUNT_BUDGET");
  });
});

describe("Genie without a model answers in code", () => {
  it("searches with the person's rules and lists safe dishes", async () => {
    process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "0";
    const a = await person(`b-${crypto.randomUUID()}@test.local`, 0);
    const r = await runGenieTurn({ actor: a, userText: "something spicy, no peanuts, under 300" });
    expect(r.text).toMatch(/Basic search/);
    expect(r.text).toMatch(/₹\d+/);
    const prices = [...r.text.matchAll(/: ₹(\d+),/g)].map((m) => Number(m[1]));
    expect(prices.length).toBeGreaterThan(0);
    expect(prices.every((p) => p <= 300)).toBe(true); // the limit in the message still applies
  });

  it("answers questions about an order from the order itself, and never cancels it", async () => {
    const a = await person(`b-${crypto.randomUUID()}@test.local`, 0);
    const ask = async (userText: string) => (await runGenieTurn({ actor: a, userText, basicOnly: true })).text;
    expect(await ask("where is my order?")).toMatch(/no orders yet/);
    const dish = (await searchRestaurants(a, { query: "paneer", limit: 1 })).restaurants[0].top_dishes[0];
    await addToCart(a, { dish_id: dish.dish_id });
    const p = await previewOrder(a);
    const placed = await placeOrder(a, { confirmation_id: p.confirmation_id, acknowledgements: p.required_acknowledgements ?? [] });
    for (const q of ["where is my order?", "order kahan hai?", "track it", "when will my food arrive?", "what's the status of my order"]) {
      const text = await ask(q);
      expect(text, q).toContain(dish.name);
      expect(text, q).toContain(placed.order_id);
      expect(text, q).toMatch(/is (?:placed|accepted|being prepared)/);
    }
    for (const q of ["cancel it", "please cancel my order", "order cancel kar do"]) expect(await ask(q), q).toMatch(/nothing has changed: tap Cancel/);
    expect((await listOrders(a, 1))[0].status).not.toBe("CANCELLED");
  });

  it("a yes with nothing to confirm is not searched for, and food requests still are", async () => {
    const a = await person(`b-${crypto.randomUUID()}@test.local`, 0);
    const ask = async (userText: string) => (await runGenieTurn({ actor: a, userText, basicOnly: true })).text;
    expect(await ask("yes, place it")).toMatch(/no preview waiting/);
    for (const q of ["order paneer under 300", "where can I get good biryani", "I want to order food, something spicy", "cancel the dosa, show me idli"]) expect(await ask(q), q).toMatch(/Basic search/);
  });

  it("never places an order: a yes points to the code-only checkout", async () => {
    const a = await person(`b-${crypto.randomUUID()}@test.local`, 0);
    const pending = { confirmationId: "cnf_basic", total: 272, requiredAcks: [], yeses: 0, previewSeq: 1, awaitingYes: true };
    const [c] = await db.insert(schema.conversations).values({ userId: a.id, pending }).returning();
    const r = await runGenieTurn({ actor: a, conversationId: c.id, userText: "yes", basicOnly: true });
    expect(r.text).toMatch(/\/checkout/);
    expect(r.placedOrderId).toBeUndefined();
  });
});
