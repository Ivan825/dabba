import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { getMenu, loadCatalogue, searchRestaurants } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("a fish allergy (not in the menu data) still keeps fish dishes out, by name", () => {
  it("search hides them, the menu explains, add_to_cart refuses", async () => {
    const [u] = await db.insert(schema.users).values({ email: `fa-${crypto.randomUUID()}@test.local`, name: "F", diet: "nonveg", allergens: ["fish"], allergiesConfirmed: true, address: defaultAddress("Mumbai"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const found = await searchRestaurants(actor, { query: "fish", limit: 20 });
    expect(found.restaurants.flatMap((r) => r.top_dishes).some((d) => /\bfish\b/i.test(d.name))).toBe(false);
    expect(found.unchecked_allergens?.allergens).toContain("fish"); // the rest of the menu is still unchecked, and says so
    const cat = await loadCatalogue();
    const fish = [...cat.dishes.values()].find((d) => /\bfish\b/i.test(d.name) && cat.restaurants.get(d.restaurantId)?.city === "Mumbai" && cat.restaurants.get(d.restaurantId)?.isOpen)!;
    const menu = await getMenu(actor, fish.restaurantId, { show_unsafe: true });
    expect(menu.dishes.some((d) => d.dish_id === fish.id)).toBe(false);
    expect(menu.unsafe_dishes?.find((d) => d.dish_id === fish.id)?.why_not[0]).toMatch(/named after fish/);
    await expect(addToCart(actor, { dish_id: fish.id })).rejects.toMatchObject({ code: "DISH_UNSAFE" });
  });
});
