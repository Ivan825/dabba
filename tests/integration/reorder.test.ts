import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { reorder } from "@/lib/commerce/reorder";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

async function person() {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `re-${crypto.randomUUID()}@test.local`, name: "Again", diet: "veg", defaultBudget: 5000, address: defaultAddress("Bengaluru"), isEval: true })
    .returning();
  return u.id;
}

describe("order again", () => {
  it("refills the cart through today's rules, leaves out what is no longer safe, and places nothing", async () => {
    const id = await person();
    const cat = await loadCatalogue();
    // Two dishes from one open restaurant: one with dairy, one with no listed allergens.
    const byR = new Map<string, typeof cat.dishes extends Map<string, infer D> ? D[] : never>();
    for (const d of cat.dishes.values()) {
      const r = cat.restaurants.get(d.restaurantId)!;
      if (r.city !== "Bengaluru" || !r.isOpen || d.vegType !== "veg") continue;
      byR.set(r.id, [...(byR.get(r.id) ?? []), d]);
    }
    const [dairy, plain] = [...byR.values()]
      .map((ds) => [ds.find((d) => d.allergens.includes("dairy") && d.price < 400), ds.find((d) => d.allergens.length === 0 && d.price < 400)])
      .find(([a, b]) => a && b)!;

    let actor = (await loadActor(id))!;
    await addToCart(actor, { dish_id: dairy!.id, quantity: 2 });
    await addToCart(actor, { dish_id: plain!.id });
    const p = await previewOrder(actor);
    const o = await placeOrder(actor, { confirmation_id: p.confirmation_id });

    await db.update(schema.users).set({ allergens: ["dairy"] }).where(eq(schema.users.id, id)); // a new allergy since
    actor = (await loadActor(id))!;
    const r = await reorder(actor, o.order_id);
    expect(r.added).toEqual([`1× ${plain!.name}`]);
    expect(r.skipped).toEqual([{ name: dairy!.name, reason: expect.stringMatching(/dairy/i) }]);
    expect(r.cart.items.map((i: { dish_id: string }) => i.dish_id)).toEqual([plain!.id]);
    expect(await db.select().from(schema.orders).where(eq(schema.orders.userId, id))).toHaveLength(1); // still only the original

    await expect(reorder((await loadActor(await person()))!, o.order_id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
