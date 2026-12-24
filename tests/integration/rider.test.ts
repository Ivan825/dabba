import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { resetLocalRateLimits } from "@/lib/auth";
import { addToCart } from "@/lib/commerce/cart";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder, trackOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { handOver, handoverPin, riderDeliveries, takeDelivery } from "@/lib/rider";

afterAll(async () => {
  await pool.end();
});

const mk = async (role: "customer" | "rider", city: "Pune" | "Delhi" = "Pune") => {
  const [u] = await db.insert(schema.users).values({ email: `rd-${crypto.randomUUID()}@test.local`, name: "Ravi Rider Kumar", diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 5000, address: { ...defaultAddress(city), line: "Flat 12, 4th Lane, near the temple" }, role, isEval: true }).returning();
  return (await loadActor(u.id))!;
};

describe("rider", () => {
  it("takes a delivery in their city (one rider only), sees the area not the address, and hands over only with the customer's code", async () => {
    const customer = await mk("customer");
    const rider = await mk("rider");
    const rival = await mk("rider");
    const elsewhere = await mk("rider", "Delhi");
    const r = (await searchRestaurants(customer, { limit: 1, max_price: 400 })).restaurants[0];
    await addToCart(customer, { dish_id: r.top_dishes[0].dish_id });
    const order = await placeOrder(customer, { confirmation_id: (await previewOrder(customer)).confirmation_id });
    // The simulator: move the order on so it is being cooked.
    await db.update(schema.orders).set({ placedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(schema.orders.id, order.order_id));

    const seen = (await riderDeliveries(rider)).find((d) => d.order_id === order.order_id)!;
    expect(seen).toBeTruthy();
    expect(seen.drop_area).toBe(`${customer.address.locality}, Pune`);
    expect(JSON.stringify(seen)).not.toMatch(/Flat 12|4th Lane|Ravi/);
    expect((await riderDeliveries(elsewhere)).some((d) => d.order_id === order.order_id)).toBe(false);
    await expect(riderDeliveries(customer)).rejects.toThrow(/rider accounts/);

    await expect(handOver(rider, order.order_id, "0000")).rejects.toThrow(/Take this delivery first/);
    await takeDelivery(rider, order.order_id);
    await expect(takeDelivery(rival, order.order_id)).rejects.toThrow(/Another rider/);
    expect((await riderDeliveries(rival)).some((d) => d.order_id === order.order_id)).toBe(false);

    const pin = (await handoverPin(customer, order.order_id))!;
    expect(pin).toMatch(/^\d{4}$/);
    expect(await handoverPin(rider, order.order_id)).toBeNull(); // only the customer gets the code
    resetLocalRateLimits();
    const wrong = pin === "0000" ? "1111" : "0000";
    await expect(handOver(rider, order.order_id, wrong)).rejects.toThrow(/doesn't match/);
    const ok = await handOver(rider, order.order_id, pin);
    expect(ok.handed_over).toBe(true);
    expect((await trackOrder(customer, order.order_id)).handed_over_at).toBe(ok.at);
    const log = await db.select({ a: schema.auditLog.action }).from(schema.auditLog).where(eq(schema.auditLog.target, order.order_id));
    expect(log.map((x) => x.a)).toEqual(["delivery.take", "delivery.wrong_code", "delivery.handed_over"]);
  });
});
