import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { resetDemoAccounts } from "@/lib/cleanup";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

async function account(email: string) {
  const [u] = await db.insert(schema.users).values({ email, name: "D", diet: "veg", address: defaultAddress("Bengaluru") }).returning();
  const a = (await loadActor(u.id))!;
  const cat = await loadCatalogue();
  const d = [...cat.dishes.values()].find((x) => x.vegType === "veg" && x.allergens.length === 0 && cat.restaurants.get(x.restaurantId)!.city === "Bengaluru" && cat.restaurants.get(x.restaurantId)!.isOpen)!;
  await addToCart(a, { dish_id: d.id });
  await db.insert(schema.mealPlans).values({ id: `mp_${crypto.randomUUID().slice(0, 10)}`, userId: u.id, name: "x", restaurantId: d.restaurantId, items: [{ dishId: d.id, quantity: 1 }], deliverAt: "13:00", days: [1], mode: "auto", maxTotal: 500, leadMinutes: 30 });
  return a;
}
const age = (userId: string, ms: number) => db.update(schema.carts).set({ updatedAt: new Date(Date.now() - ms) }).where(eq(schema.carts.userId, userId));
const plansOf = (userId: string) => db.select().from(schema.mealPlans).where(eq(schema.mealPlans.userId, userId));

describe("shared demo accounts start clean for the next person", () => {
  it("empties an idle demo cart and removes its meal plans; a demo cart in use is left alone", async () => {
    const idle = await account(`demo-${crypto.randomUUID().slice(0, 8)}@twiggy.test`);
    const busy = await account(`demo-${crypto.randomUUID().slice(0, 8)}@twiggy.test`);
    await age(idle.id, 2 * 3600_000);
    await resetDemoAccounts(idle.id);
    await resetDemoAccounts(busy.id);
    expect((await viewCart(idle)).items).toHaveLength(0);
    expect(await plansOf(idle.id)).toHaveLength(0);
    expect((await viewCart(busy)).items).toHaveLength(1);
  });

  it("never touches a real account", async () => {
    const real = await account(`real-${crypto.randomUUID().slice(0, 8)}@example.com`);
    await age(real.id, 5 * 3600_000);
    await resetDemoAccounts();
    expect((await viewCart(real)).items).toHaveLength(1);
    expect(await plansOf(real.id)).toHaveLength(1);
  });
});
