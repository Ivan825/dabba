import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { combosFor } from "@/lib/commerce/combos";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { dishViolations } from "@/lib/safety";

afterAll(async () => {
  await pool.end();
});

describe("budget combos", () => {
  it("feed everyone within budget, with only safe dishes, at most two of one, from open restaurants in the city", async () => {
    const [u] = await db.insert(schema.users).values({ email: `cb-${crypto.randomUUID()}@test.local`, name: "C", diet: "veg", allergens: ["peanut", "dairy"], address: defaultAddress("Mumbai"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const combos = await combosFor(actor, { people: 4, budget: 1500 });
    expect(combos.length).toBeGreaterThan(0);
    for (const c of combos) {
      const r = cat.restaurants.get(c.restaurant_id)!;
      expect(r.city).toBe("Mumbai");
      expect(r.isOpen).toBe(true);
      expect(c.items.reduce((n, i) => n + i.quantity, 0)).toBe(4);
      expect(c.total).toBe(c.items.reduce((s, i) => s + i.price * i.quantity, 0));
      expect(c.total).toBeLessThanOrEqual(1500);
      for (const i of c.items) {
        expect(i.quantity).toBeLessThanOrEqual(2);
        expect(dishViolations(cat.dishes.get(i.dish_id)!, { diet: "veg", allergens: ["peanut", "dairy"] })).toEqual([]);
      }
    }
    expect(await combosFor(actor, { people: 10, budget: 60 })).toEqual([]);
    await expect(combosFor(actor, { people: 0, budget: 500 })).rejects.toThrow(/1 to 20/);
  });
});
