import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("preview compared with the last order from the same kitchen", () => {
  it("is absent the first time and states the difference the next time", async () => {
    const [u] = await db.insert(schema.users).values({ email: `cl-${crypto.randomUUID()}@test.local`, name: "C", diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 5000, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const r = (await searchRestaurants(actor, { limit: 1, max_price: 400 })).restaurants[0];
    const [a, b] = r.top_dishes;
    await addToCart(actor, { dish_id: a.dish_id });
    const first = await previewOrder(actor);
    expect(first.compared_to_last).toBeUndefined();
    await placeOrder(actor, { confirmation_id: first.confirmation_id });
    await addToCart(actor, { dish_id: (b ?? a).dish_id, quantity: 2 });
    const next = await previewOrder(actor);
    expect(next.compared_to_last).toMatchObject({ total: first.total, difference: next.total - first.total });
    expect(next.compared_to_last!.line).toMatch(/your last order here/);
  });
});
