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
