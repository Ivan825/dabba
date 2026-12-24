import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, clearCart } from "@/lib/commerce/cart";
import { loadCatalogue, searchRestaurants } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { partnerOrders, partnerSetSoldOut } from "@/lib/partner";
import { riderDeliveries, takeDelivery } from "@/lib/rider";
import { isSandboxEmail, isSandboxed } from "@/lib/sandbox";
import { dayFigures, openTicket, queue, staffReply } from "@/lib/support";
import { eq } from "drizzle-orm";

afterAll(async () => {
  await pool.end();
});

const id = () => crypto.randomUUID().slice(0, 8);
async function mk(email: string, role: "customer" | "staff" | "partner" | "rider" = "customer", partnerRestaurantId: string | null = null) {
  const [u] = await db
    .insert(schema.users)
    .values({ email, name: "Test Person", diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 5000, address: defaultAddress("Bengaluru"), role, partnerRestaurantId, isEval: true })
    .returning();
  return (await loadActor(u.id))!;
}

describe("the public demo's staff, partner and rider logins are sandboxed", () => {
  it("knows sandbox emails", () => {
    for (const e of ["asha@twiggy.test", "guest-1@guest.twiggy.test", "eval-x@eval.twiggy.test", "OPS@TWIGGY.TEST"]) expect(isSandboxEmail(e), e).toBe(true);
    for (const e of ["me@gmail.com", "twiggy.test@gmail.com", "x@nottwiggy.test", "a@test.local", ""]) expect(isSandboxEmail(e), e).toBe(false);
    expect(isSandboxed({ email: "asha@twiggy.test" })).toBe(false); // a customer has no role to sandbox
  });

  it("sandboxed staff see and answer only sandbox people's requests", async () => {
    const cat = await loadCatalogue();
    const r = [...cat.restaurants.values()].filter((x) => x.isOpen && x.city === "Bengaluru").sort((a, b) => a.id.localeCompare(b.id))[3];
    const dish = cat.dishesByRestaurant.get(r.id)!.find((d) => d.price <= 400)!;
    const real = await mk(`real-${id()}@test.local`);
    const guest = await mk(`guest-${id()}@guest.twiggy.test`);
    const demoStaff = await mk(`ops-${id()}@twiggy.test`, "staff");
    const realStaff = await mk(`staff-${id()}@test.local`, "staff");
    for (const c of [real, guest]) {
      await clearCart(c);
      await addToCart(c, { dish_id: dish.id });
      await placeOrder(c, { confirmation_id: (await previewOrder(c)).confirmation_id });
    }
    const realTicket = (await openTicket(real, { subject: "real", body: "help" })).ticket_id;
    const guestTicket = (await openTicket(guest, { subject: "guest", body: "help" })).ticket_id;
    const seen = (await queue(demoStaff, "open", 10_000)).map((t) => t.id);
    expect(seen).toContain(guestTicket);
    expect(seen).not.toContain(realTicket);
    await expect(staffReply(demoStaff, realTicket, "hi")).rejects.toThrow(/No such request/);
    await staffReply(demoStaff, guestTicket, "hi");
    expect((await queue(realStaff, "open", 10_000)).map((t) => t.id)).toContain(realTicket);
    expect((await dayFigures(demoStaff)).sandboxed).toBe(true);
    expect((await dayFigures(realStaff)).sandboxed).toBe(false);

    // A sandboxed partner sees only sandbox customers' orders, and its sold-out mark is seen only by sandbox shoppers.
    const demoPartner = await mk(`partner-${id()}@twiggy.test`, "partner", r.id);
    const orders = await partnerOrders(demoPartner);
    expect(orders.every((o) => o.customer === "Test")).toBe(true);
    const ids = new Set(orders.map((o) => o.order_id));
    const [realOrder] = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, real.id));
    const [guestOrder] = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, guest.id));
    expect(ids.has(guestOrder.id)).toBe(true);
    expect(ids.has(realOrder.id)).toBe(false);
    try {
      const mark = await partnerSetSoldOut(demoPartner, dish.id, true);
      expect(mark.seen_by).toMatch(/demo, guest and eval/);
      await clearCart(real);
      await clearCart(guest);
      await addToCart(real, { dish_id: dish.id }); // a real shopper never sees the demo's mark
      await expect(addToCart(guest, { dish_id: dish.id })).rejects.toMatchObject({ code: "SOLD_OUT" });
      const found = await searchRestaurants(real, { query: dish.name, limit: 20 });
      expect(found.restaurants.flatMap((x) => x.top_dishes).some((d) => d.dish_id === dish.id)).toBe(true);
    } finally {
      await partnerSetSoldOut(demoPartner, dish.id, false);
      await clearCart(real);
    }

    // A sandboxed rider sees and takes only sandbox people's deliveries.
    await db.update(schema.orders).set({ placedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(schema.orders.id, realOrder.id));
    await db.update(schema.orders).set({ placedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(schema.orders.id, guestOrder.id));
    const demoRider = await mk(`rider-${id()}@twiggy.test`, "rider");
    const list = (await riderDeliveries(demoRider)).map((d) => d.order_id);
    expect(list).toContain(guestOrder.id);
    expect(list).not.toContain(realOrder.id);
    await expect(takeDelivery(demoRider, realOrder.id)).rejects.toThrow(/No such delivery/);
    await takeDelivery(demoRider, guestOrder.id);
  });
});
