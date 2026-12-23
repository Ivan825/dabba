import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { actorFromBearer, createApiToken } from "@/lib/auth";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { forgetPreferences, rateSpice } from "@/lib/commerce/preferences";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("what Genie learns, and forgetting it", () => {
  it("a spice rating is learned, shown to assistants, and forgotten on request; only the person can forget", async () => {
    const [u] = await db.insert(schema.users).values({ email: `pref-${crypto.randomUUID()}@test.local`, name: "Pref", diet: "nonveg", defaultBudget: 2000, address: defaultAddress("Delhi"), isEval: true }).returning();
    let actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const hot = [...cat.dishes.values()].find((d) => {
      const r = cat.restaurants.get(d.restaurantId)!;
      return r.city === "Delhi" && r.isOpen && d.spiceLevel === 5 && d.price < 600;
    })!;
    await addToCart(actor, { dish_id: hot.id });
    const o = await placeOrder(actor, { confirmation_id: (await previewOrder(actor)).confirmation_id });

    const r = await rateSpice(actor, o.order_id, "too_hot");
    expect(r).toMatchObject({ hottest_spice: 5, spice_comfort: 4, ratings: 1 });
    actor = (await loadActor(u.id))!;
    expect(actor.preferences).toEqual({ spiceComfort: 4, spiceRatings: 1 });

    const { token } = await createApiToken(u.id, "Cursor");
    await expect(forgetPreferences((await actorFromBearer(`Bearer ${token}`))!)).rejects.toMatchObject({ code: "DELEGATION_LIMIT" });

    expect(await forgetPreferences(actor)).toEqual({ forgotten: true });
    expect((await loadActor(u.id))!.preferences).toEqual({});
    const [order] = await db.select({ rating: schema.orders.spiceRating }).from(schema.orders).where(eq(schema.orders.id, o.order_id));
    expect(order.rating).toBe("too_hot"); // the person's record of the order stays
  });
});
