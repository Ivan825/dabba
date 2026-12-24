import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addAddress, listAddresses, removeAddress, useAddress } from "@/lib/addresses";
import { addToCart } from "@/lib/commerce/cart";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("address book", () => {
  it("saves addresses, switches city for search, empties the cart on a city change, and refuses bad ones", async () => {
    const [u] = await db.insert(schema.users).values({ email: `ab-${crypto.randomUUID()}@test.local`, name: "A", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    await addAddress(u.id, { label: "Mum's place", city: "Pune", locality: "Koregaon Park" });
    const book = await listAddresses(u.id);
    expect(book.saved.map((a) => a.label)).toEqual(expect.arrayContaining(["Home", "Mum's place"]));
    await expect(addAddress(u.id, { label: "Moon", city: "Goa", locality: "Anjuna" })).rejects.toThrow(/delivers in/);
    await expect(addAddress(u.id, { label: "mum's place", city: "Pune", locality: "Koregaon Park" })).rejects.toThrow(/already have/);

    const r = await searchRestaurants((await loadActor(u.id))!, { limit: 1 });
    await addToCart((await loadActor(u.id))!, { dish_id: r.restaurants[0].top_dishes[0].dish_id });
    const switched = await useAddress(u.id, "Mum's place");
    expect(switched.cityChanged).toBe(true);
    expect(await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, u.id))).toEqual([]);
    const actor = (await loadActor(u.id))!;
    expect(actor.address.city).toBe("Pune");
    expect((await searchRestaurants(actor, { limit: 3 })).city).toBe("Pune");

    await expect(removeAddress(u.id, "Mum's place")).rejects.toThrow(/in use/);
    await useAddress(u.id, "Home");
    await removeAddress(u.id, "Mum's place");
    expect((await listAddresses(u.id)).saved.map((a) => a.label)).toEqual(["Home"]);
  });
});

import { previewOrder, placeOrder } from "@/lib/commerce/orders";
import { clearStaleCartRules, rememberSearchLimits } from "@/lib/commerce/cart";

describe("an address switch voids the open preview; a new chat drops stale cart rules", () => {
  it("previewed for Home, switched to Office: the old confirmation can't place", async () => {
    const [u] = await db.insert(schema.users).values({ email: `as-${crypto.randomUUID()}@test.local`, name: "A", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    await addAddress(u.id, { label: "Office", city: "Bengaluru", locality: "Indiranagar" });
    const actor = (await loadActor(u.id))!;
    const r = (await searchRestaurants(actor, { limit: 1, max_price: 400 })).restaurants[0];
    await addToCart(actor, { dish_id: r.top_dishes[0].dish_id });
    const p = await previewOrder(actor);
    await useAddress(u.id, "Office");
    await expect(placeOrder((await loadActor(u.id))!, { confirmation_id: p.confirmation_id })).rejects.toMatchObject({ code: "CART_CHANGED" });
  });
  it("cart rules said in an earlier chat are cleared when the cart is empty, kept when it isn't", async () => {
    const [u] = await db.insert(schema.users).values({ email: `sr-${crypto.randomUUID()}@test.local`, name: "S", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    await rememberSearchLimits(actor, { avoid_allergens: ["gluten"] });
    expect(await clearStaleCartRules(actor)).toBe(true);
    const [c] = await db.select().from(schema.carts).where(eq(schema.carts.userId, u.id));
    expect(c.constraints).toEqual({});
    const r = (await searchRestaurants(actor, { limit: 1, max_price: 400 })).restaurants[0];
    await addToCart(actor, { dish_id: r.top_dishes[0].dish_id });
    await rememberSearchLimits(actor, { avoid_allergens: ["soy"] });
    expect(await clearStaleCartRules(actor)).toBe(false);
  });
});
