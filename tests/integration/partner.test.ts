import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { getMenu, loadCatalogue, searchRestaurants } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { endOfDayIST } from "@/lib/commerce/sold-out";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { partnerMenu, partnerOrders, partnerSetSoldOut } from "@/lib/partner";

afterAll(async () => {
  await pool.end();
});

describe("restaurant partner", () => {
  it("sees today's orders (first names only) and a sold-out mark stops search, carts, previews and placing", async () => {
    const cat = await loadCatalogue();
    const r = [...cat.restaurants.values()].filter((x) => x.isOpen && x.city === "Bengaluru").sort((a, b) => b.id.localeCompare(a.id))[0];
    const dish = cat.dishesByRestaurant.get(r.id)!.find((d) => d.price <= 400)!;
    const mk = async (role: "customer" | "partner", name: string) => {
      const [u] = await db
        .insert(schema.users)
        .values({ email: `pt-${crypto.randomUUID()}@test.local`, name, diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 5000, address: defaultAddress("Bengaluru"), role, partnerRestaurantId: role === "partner" ? r.id : null, isEval: true })
        .returning();
      return (await loadActor(u.id))!;
    };
    const partner = await mk("partner", "Kitchen Kumar");
    const customer = await mk("customer", "Priya Shah");
    const other = await mk("customer", "Other Person");

    await addToCart(customer, { dish_id: dish.id });
    await placeOrder(customer, { confirmation_id: (await previewOrder(customer)).confirmation_id });
    const orders = await partnerOrders(partner);
    expect(orders[0]).toMatchObject({ customer: "Priya", items: [{ name: dish.name, quantity: 1 }] });
    expect(JSON.stringify(orders)).not.toMatch(/address|@test\.local|Shah/);
    await expect(partnerOrders(customer)).rejects.toThrow(/partner accounts/);

    await addToCart(other, { dish_id: dish.id });
    try {
      const marked = await partnerSetSoldOut(partner, dish.id, true);
      expect(new Date(marked.until!).getTime()).toBe(endOfDayIST().getTime());
      expect((await partnerMenu(partner)).dishes.find((d) => d.dish_id === dish.id)?.sold_out).toBe(true);
      const found = await searchRestaurants(other, { query: dish.name, limit: 20 });
      expect(found.restaurants.flatMap((x) => x.top_dishes).some((d) => d.dish_id === dish.id)).toBe(false);
      expect((await getMenu(other, r.id)).sold_out_today).toContain(dish.name);
      expect((await getMenu(other, r.id)).sold_out_dishes).toContainEqual({ dish_id: dish.id, name: dish.name }); // what "tell me when it's back" watches
      await expect(addToCart(other, { dish_id: dish.id })).rejects.toMatchObject({ code: "SOLD_OUT" });
      await expect(previewOrder(other)).rejects.toMatchObject({ code: "SOLD_OUT" });
      await addToCart(other, { dish_id: dish.id, mode: "set", quantity: 0 }); // removing it is fine
      expect((await viewCart(other)).items).toEqual([]);
      await expect(partnerSetSoldOut(partner, cat.dishesByRestaurant.get([...cat.restaurants.keys()].find((k) => k !== r.id)!)![0].id, true)).rejects.toThrow(/isn't on your menu/);
      const log = await db.select().from(schema.auditLog).where(eq(schema.auditLog.actorId, partner.id));
      expect(log.map((e) => e.action)).toEqual(["dish.sold_out"]);
    } finally {
      await partnerSetSoldOut(partner, dish.id, false);
    }
    await addToCart(other, { dish_id: dish.id });
    expect((await viewCart(other)).items).toHaveLength(1);
  });
});
