import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor, type Actor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

/** Calls that race on one person's cart, as two tabs, two assistants, or a retrying client would. */
async function makeUser(): Promise<Actor> {
  const [u] = await db.insert(schema.users).values({ email: `race-${crypto.randomUUID()}@test.local`, name: "Race", diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 5000, address: defaultAddress("Bengaluru"), isEval: true }).returning();
  return (await loadActor(u.id))!;
}
async function twoRestaurants() {
  const cat = await loadCatalogue();
  const out: { r: string; d: string }[] = [];
  for (const r of cat.restaurants.values()) {
    if (r.city !== "Bengaluru" || !r.isOpen) continue;
    const d = (cat.dishesByRestaurant.get(r.id) ?? []).find((x) => !x.allergens.length && x.price < 300);
    if (d) out.push({ r: r.id, d: d.id });
    if (out.length === 2) return out;
  }
  throw new Error("need two restaurants");
}
afterAll(async () => {
  await pool.end();
});

describe("racing calls on one cart", () => {
  it("10 adds of one dish at once, no idempotency key: none is lost", async () => {
    const u = await makeUser();
    const [{ d }] = await twoRestaurants();
    const res = await Promise.allSettled(Array.from({ length: 10 }, () => addToCart(u, { dish_id: d, quantity: 1 })));
    const ok = res.filter((r) => r.status === "fulfilled").length;
    const q = (await viewCart(u)).items.find((i) => i.dish_id === d)?.quantity ?? 0;
    // Every add that reported success is in the cart: no lost update.
    expect(q).toBe(ok);
    expect(ok).toBeGreaterThan(0);
  });

  it("adds from two restaurants at once into an empty cart: the cart ends with one restaurant", async () => {
    const u = await makeUser();
    const [a, b] = await twoRestaurants();
    await Promise.allSettled([...Array.from({ length: 5 }, () => addToCart(u, { dish_id: a.d, quantity: 1 })), ...Array.from({ length: 5 }, () => addToCart(u, { dish_id: b.d, quantity: 1 }))]);
    const cart = await viewCart(u);
    const lines = await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id));
    const cat = await loadCatalogue();
    expect(new Set(lines.map((l) => cat.dishes.get(l.dishId)!.restaurantId)).size).toBe(1);
    expect(cart.items.length).toBeGreaterThan(0);
  });

  it("an add that lands between preview and place voids the preview", async () => {
    const u = await makeUser();
    const [{ d }] = await twoRestaurants();
    await addToCart(u, { dish_id: d, quantity: 1 });
    const p = await previewOrder(u);
    await addToCart(u, { dish_id: d, quantity: 1 });
    await expect(placeOrder(u, { confirmation_id: p.confirmation_id })).rejects.toBeInstanceOf(CommerceError);
    expect(await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).toHaveLength(0);
  });

  it("place and an add racing: either the order has exactly what was previewed, or nothing is placed", async () => {
    const u = await makeUser();
    const [{ d }] = await twoRestaurants();
    await addToCart(u, { dish_id: d, quantity: 1 });
    const p = await previewOrder(u);
    await Promise.allSettled([placeOrder(u, { confirmation_id: p.confirmation_id }), addToCart(u, { dish_id: d, quantity: 2 })]);
    const orders = await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id));
    expect(orders.length).toBeLessThanOrEqual(1);
    if (orders.length) expect(orders[0].total).toBe(p.total);
  });
});
