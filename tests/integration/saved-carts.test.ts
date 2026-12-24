import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { listSavedCarts, restoreSavedCart, saveCart } from "@/lib/commerce/saved-carts";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { eq } from "drizzle-orm";

afterAll(async () => {
  await pool.end();
});

describe("saved dabbas", () => {
  it("save, restore through the cart checks, and skip what is no longer safe", async () => {
    const [u] = await db.insert(schema.users).values({ email: `sc-${crypto.randomUUID()}@test.local`, name: "S", diet: "nonveg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    let actor = (await loadActor(u.id))!;
    const r = (await searchRestaurants(actor, { limit: 1 })).restaurants[0];
    const [a, b] = r.top_dishes;
    await addToCart(actor, { dish_id: a.dish_id, quantity: 2 });
    await addToCart(actor, { dish_id: b.dish_id });
    await expect(saveCart(actor, "")).resolves.toMatchObject({ name: r.name });
    const saved = await listSavedCarts(actor);
    expect(saved[0].items.map((i) => i.quantity)).toEqual([2, 1]);

    // Meanwhile the person becomes allergic to something in dish b (if it has an allergen) or vegetarian.
    await db.update(schema.users).set({ diet: "veg", allergens: [...b.allergens] }).where(eq(schema.users.id, u.id));
    actor = (await loadActor(u.id))!;
    const out = await restoreSavedCart(actor, saved[0].id);
    const unsafeB = b.veg_type !== "veg" || b.allergens.length > 0;
    if (unsafeB) expect(out.skipped.map((s) => s.dish_id)).toContain(b.dish_id);
    for (const i of (await viewCart(actor)).items) expect(i.dish_id === b.dish_id && unsafeB).toBe(false);
  });
});
