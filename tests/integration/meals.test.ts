import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { actOnRun, createPlan, describeSchedule, istDate, istInstant, listPlans, occurrences, processDueRuns, setPlanPaused } from "@/lib/commerce/meals";
import { loadActor, type Actor } from "@/lib/commerce/users";
import { createApiToken } from "@/lib/auth";
import { GET as listRoute, POST as planRoute } from "@/app/api/meals/route";
import { POST as runRoute } from "@/app/api/meals/runs/[id]/route";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

// A fixed morning tomorrow (IST), so lunch times are always ahead of "now".
const TOMORROW = istDate(new Date(Date.now() + 86400_000));
const MORNING = istInstant(TOMORROW, "09:00");

async function person(allergens: string[] = []): Promise<Actor> {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `meal-${crypto.randomUUID()}@test.local`, name: "Meals", diet: "veg", allergens, address: defaultAddress("Bengaluru"), isEval: true })
    .returning();
  return (await loadActor(u.id))!;
}

/** A cheap veg dish with no allergens, and one with dairy, at the same open Bengaluru restaurant. */
async function dishes() {
  const cat = await loadCatalogue();
  for (const r of cat.restaurants.values()) {
    if (r.city !== "Bengaluru" || !r.isOpen) continue;
    const menu = cat.dishesByRestaurant.get(r.id) ?? [];
    const plain = menu.find((d) => d.vegType === "veg" && d.allergens.length === 0 && d.price < 400);
    const dairy = menu.find((d) => d.vegType === "veg" && d.allergens.includes("dairy") && d.price < 400);
    if (plain && dairy) return { r, plain, dairy };
  }
  throw new Error("no restaurant with both");
}

async function planFromCart(a: Actor, dishId: string, extra: Partial<Parameters<typeof createPlan>[1]> = {}) {
  await addToCart(a, { dish_id: dishId });
  return createPlan(a, { source: { cart: true }, time: "13:00", on_date: TOMORROW, mode: "auto", ...extra }, MORNING);
}
const runsOf = (planId: string) => db.select().from(schema.mealRuns).where(eq(schema.mealRuns.planId, planId));
const ordersOf = (userId: string) => db.select().from(schema.orders).where(eq(schema.orders.userId, userId));

describe("schedules", () => {
  it("describes and expands a weekly repeat and a one-off date", () => {
    expect(describeSchedule({ onDate: null, days: [1, 2, 3, 4, 5], deliverAt: "13:00" })).toBe("Every weekday at 13:00");
    expect(describeSchedule({ onDate: null, days: [0, 6], deliverAt: "20:30" })).toBe("Every Sun, Sat at 20:30");
    expect(occurrences({ onDate: null, days: [0, 1, 2, 3, 4, 5, 6], deliverAt: "13:00" }, MORNING).length).toBeGreaterThanOrEqual(7);
    const once = occurrences({ onDate: TOMORROW, days: [], deliverAt: "13:00" }, MORNING);
    expect(once.map((d) => d.toISOString())).toEqual([istInstant(TOMORROW, "13:00").toISOString()]);
  });
});

describe("a meal booked ahead", () => {
  it("is ordered by itself at its time, once, without touching the cart", async () => {
    const a = await person();
    const { plain, dairy } = await dishes();
    const { plan } = await planFromCart(a, plain.id);
    expect(plan.schedule).toMatch(/^Once on/);
    // The person carries on shopping meanwhile.
    await addToCart(a, { dish_id: dairy.id });
    const [run] = await runsOf(plan.id);
    expect(run.status).toBe("scheduled");

    // Before its time: nothing happens.
    await processDueRuns(new Date(run.dueAt.getTime() - 60_000), a.id);
    expect(await ordersOf(a.id)).toHaveLength(0);

    // Two processors at once, at its time: one order.
    const due = new Date(run.dueAt.getTime() + 60_000);
    await Promise.all([processDueRuns(due), processDueRuns(due), processDueRuns(due, a.id)]);
    const orders = await ordersOf(a.id);
    expect(orders).toHaveLength(1);
    expect(orders[0].lines.map((l) => l.dishId)).toEqual([plain.id]);
    const [after] = await runsOf(plan.id);
    expect(after).toMatchObject({ status: "placed", orderId: orders[0].id });
    // The cart is as the person left it (a normal order empties it; a planned one doesn't).
    expect((await viewCart(a)).items.map((i) => i.dish_id).sort()).toEqual([plain.id, dairy.id].sort());
    // And again later: still one.
    await processDueRuns(new Date(due.getTime() + 5 * 60_000));
    expect(await ordersOf(a.id)).toHaveLength(1);
  });

  it('"ask" waits for the person\'s tap, then orders', async () => {
    const a = await person();
    const { plain } = await dishes();
    const { plan } = await planFromCart(a, plain.id, { mode: "ask" });
    const [run] = await runsOf(plan.id);
    await processDueRuns(new Date(run.dueAt.getTime() + 60_000), a.id);
    expect((await runsOf(plan.id))[0]).toMatchObject({ status: "needs_you", reason: "Waiting for your tap." });
    expect(await ordersOf(a.id)).toHaveLength(0);
    const placed = await actOnRun(a, run.id, "order_now");
    expect(placed.status).toBe("placed");
    expect(await ordersOf(a.id)).toHaveLength(1);
    await expect(actOnRun(a, run.id, "order_now")).rejects.toBeInstanceOf(CommerceError);
  });

  it("is held, not ordered, when the person's allergies changed since planning", async () => {
    const a = await person();
    const { dairy } = await dishes();
    const { plan } = await planFromCart(a, dairy.id);
    await db.update(schema.users).set({ allergens: ["dairy"] }).where(eq(schema.users.id, a.id));
    const changed = (await loadActor(a.id))!;
    const [run] = await runsOf(plan.id);
    await processDueRuns(new Date(run.dueAt.getTime() + 60_000), a.id);
    const [held] = await runsOf(plan.id);
    expect(held.status).toBe("needs_you");
    expect(held.reason).toMatch(/Held, not ordered: .*dairy/i);
    expect(await ordersOf(a.id)).toHaveLength(0);
    const guards = await db.select().from(schema.guardrailEvents).where(and(eq(schema.guardrailEvents.userId, a.id), eq(schema.guardrailEvents.code, "MEAL_PLAN_HELD")));
    expect(guards).toHaveLength(1);
    // Even the person's own tap can't order it now.
    await expect(actOnRun(changed, run.id, "order_now")).rejects.toMatchObject({ code: "DISH_UNSAFE" });
    expect(await ordersOf(a.id)).toHaveLength(0);
  });

  it("is held when the restaurant is closed, and when the price went over the cap; the person can still order over the cap", async () => {
    const { r, plain } = await dishes();
    const a = await person();
    const { plan } = await planFromCart(a, plain.id);
    const [run] = await runsOf(plan.id);
    await db.update(schema.restaurants).set({ isOpen: false }).where(eq(schema.restaurants.id, r.id));
    await loadCatalogue(true);
    try {
      await processDueRuns(new Date(run.dueAt.getTime() + 60_000), a.id);
      expect((await runsOf(plan.id))[0].reason).toMatch(/closed/);
    } finally {
      await db.update(schema.restaurants).set({ isOpen: true }).where(eq(schema.restaurants.id, r.id));
      await loadCatalogue(true);
    }

    const b = await person();
    const { plan: p2 } = await planFromCart(b, plain.id);
    await db.update(schema.mealPlans).set({ maxTotal: 10 }).where(eq(schema.mealPlans.id, p2.id)); // as if prices rose past it
    const [run2] = await runsOf(p2.id);
    await processDueRuns(new Date(run2.dueAt.getTime() + 60_000), b.id);
    expect((await runsOf(p2.id))[0].reason).toMatch(/over the ₹10 you allowed/);
    expect(await ordersOf(b.id)).toHaveLength(0);
    expect((await actOnRun(b, run2.id, "order_now")).status).toBe("placed");
  });

  it("can be skipped, and a plan paused and resumed", async () => {
    const a = await person();
    const { plain } = await dishes();
    const { plan } = await planFromCart(a, plain.id, { on_date: undefined, days: [0, 1, 2, 3, 4, 5, 6] });
    const runs = await runsOf(plan.id);
    expect(runs.length).toBeGreaterThanOrEqual(7);
    await actOnRun(a, runs[0].id, "skip");
    await processDueRuns(new Date(runs[0].dueAt.getTime() + 60_000), a.id);
    expect(await ordersOf(a.id)).toHaveLength(0);
    await setPlanPaused(a, plan.id, true, MORNING);
    expect((await runsOf(plan.id)).filter((r) => r.status === "scheduled")).toHaveLength(0);
    await setPlanPaused(a, plan.id, false, MORNING);
    expect((await runsOf(plan.id)).filter((r) => r.status === "scheduled").length).toBeGreaterThan(0);
    const listed = await listPlans(a, MORNING);
    expect(listed.plans[0]).toMatchObject({ id: plan.id, paused: false, mode: "auto" });
    expect(listed.plans[0].schedule).toBe("Every day at 13:00");
  });

  it("refuses what couldn't be ordered: a past time, no days, an unsafe dish, someone else's order", async () => {
    const a = await person(["dairy"]);
    const { plain, dairy } = await dishes();
    await addToCart(a, { dish_id: plain.id });
    await expect(createPlan(a, { source: { cart: true }, time: "08:00", on_date: istDate(MORNING), mode: "auto" }, MORNING)).rejects.toThrow(/already passed/);
    await expect(createPlan(a, { source: { cart: true }, time: "13:00", mode: "auto" }, MORNING)).rejects.toThrow(/weekday/);
    await expect(createPlan(a, { source: { cart: true }, time: "25:00", on_date: TOMORROW, mode: "auto" }, MORNING)).rejects.toThrow(/HH:MM/);
    // An order of someone else's.
    const b = await person();
    const { plan } = await planFromCart(b, plain.id);
    const [run] = await runsOf(plan.id);
    await actOnRun(b, run.id, "order_now");
    const [order] = await ordersOf(b.id);
    await expect(createPlan(a, { source: { order_id: order.id }, time: "13:00", on_date: TOMORROW, mode: "auto" }, MORNING)).rejects.toThrow(/isn't one of yours/);
    // A dish that breaks the person's rules (planned before an allergy was added would be held; planning it now is refused).
    const c = await person();
    await addToCart(c, { dish_id: dairy.id });
    await db.update(schema.users).set({ allergens: ["dairy"] }).where(eq(schema.users.id, c.id));
    await expect(createPlan((await loadActor(c.id))!, { source: { cart: true }, time: "13:00", on_date: TOMORROW, mode: "auto" }, MORNING)).rejects.toMatchObject({ code: "DISH_UNSAFE" });
    // Someone else's run.
    await expect(actOnRun(a, run.id, "skip")).rejects.toThrow(/isn't one of yours/);
  });

  it("a repeat from a past order uses that order's dishes", async () => {
    const a = await person();
    const { plain } = await dishes();
    const { plan } = await planFromCart(a, plain.id);
    const [run] = await runsOf(plan.id);
    await actOnRun(a, run.id, "order_now");
    const [order] = await ordersOf(a.id);
    const { plan: weekly } = await createPlan(a, { source: { order_id: order.id }, time: "20:00", days: [5], mode: "ask" }, MORNING);
    expect(weekly.schedule).toBe("Every Fri at 20:00");
    expect(weekly.total_now).toBe(order.total);
  });
});

describe("only the person plans meals", () => {
  it("an assistant's token is refused on every meal route", async () => {
    const a = await person();
    const { token } = await createApiToken(a.id, "Some assistant");
    const h = { authorization: `Bearer ${token}`, "content-type": "application/json" };
    const plan = await planRoute(new Request("http://x/api/meals", { method: "POST", headers: h, body: JSON.stringify({ source: { cart: true }, time: "13:00", days: [1], mode: "auto" }) }), undefined as never);
    const list = await listRoute(new Request("http://x/api/meals", { headers: h }), undefined as never);
    const run = await runRoute(new Request("http://x/api/meals/runs/mr_x", { method: "POST", headers: h, body: JSON.stringify({ action: "order_now" }) }), { params: Promise.resolve({ id: "mr_x" }) });
    expect([plan.status, list.status, run.status]).toEqual([403, 403, 403]);
    expect(await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.userId, a.id))).toHaveLength(0);
  });
});
