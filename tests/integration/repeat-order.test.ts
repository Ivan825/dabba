import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { cancelOrder, placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

afterAll(async () => {
  await pool.end();
});

describe("a repeat of a recent order is pointed out on the preview", () => {
  it("same dishes from the same restaurant within 30 minutes: repeat_of and a warning; 30-day spend adds up", async () => {
    const [u] = await db.insert(schema.users).values({ email: `rep-${crypto.randomUUID()}@test.local`, name: "R", diet: "veg", allergens: [], defaultBudget: 2000, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const [a, b] = [...cat.restaurants.values()].filter((r) => r.city === "Bengaluru" && r.isOpen).flatMap((r) => (cat.dishesByRestaurant.get(r.id) ?? []).filter((d) => dishViolations(d, { diet: "veg", allergens: [] }).length === 0 && d.price < 300)).filter((d, i, all) => all.findIndex((x) => x.restaurantId === d.restaurantId) === i);

    await addToCart(actor, { dish_id: a.id, quantity: 2 });
    const first = await previewOrder(actor);
    expect(first.repeat_of).toBeUndefined();
    expect(first.spent_last_30_days).toBe(0);
    const placed = (await placeOrder(actor, { confirmation_id: first.confirmation_id, acknowledgements: first.required_acknowledgements })) as { order_id: string };

    await addToCart(actor, { dish_id: a.id, quantity: 2 });
    const again = await previewOrder(actor);
    expect(again.repeat_of).toMatchObject({ order_id: placed.order_id });
    expect(again.summary).toMatch(/double order/);
    expect(again.spent_last_30_days).toBe(first.total);

    // A different order isn't a repeat; a cancelled one doesn't count as spent.
    await addToCart(actor, { dish_id: b.id, quantity: 1, replace_cart: true });
    expect((await previewOrder(actor)).repeat_of).toBeUndefined();
    await cancelOrder(actor, placed.order_id);
    expect((await previewOrder(actor)).spent_last_30_days).toBe(0);
  });
});
