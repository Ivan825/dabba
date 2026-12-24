import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

/**
 * Hinglish requests wrap a dish in filler ("masala dosa chahiye", "bhai paneer tikka bhejo"). The
 * filler must change nothing: every dish × wrapper gives exactly the bare dish's results.
 */
const DISHES = ["masala dosa", "paneer tikka", "dal makhani", "veg biryani", "pav bhaji", "chole bhature"];
const WRAPS: ((d: string) => string)[] = [
  (d) => `${d} chahiye`,
  (d) => `mujhe ${d} chahiye`,
  (d) => `bhai ${d} bhejo`,
  (d) => `${d} order karo`,
  (d) => `ek ${d} de do`,
  (d) => `${d} milega kya`,
  (d) => `accha ${d} wala`,
  (d) => `abhi ${d} khana hai`,
  (d) => `yaar ${d} mangwa do please`,
  (d) => `${d} please`,
];

describe("Hinglish filler never changes a search", () => {
  it("every dish wrapped in filler finds exactly what the bare dish finds", async () => {
    const [u] = await db.insert(schema.users).values({ email: `hg-${crypto.randomUUID()}@test.local`, name: "H", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Mumbai"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const key = (r: Awaited<ReturnType<typeof searchRestaurants>>) => JSON.stringify(r.restaurants.map((x) => [x.restaurant_id, x.top_dishes.map((d) => d.dish_id)]));
    const wrong: string[] = [];
    for (const d of DISHES) {
      const bare = key(await searchRestaurants(actor, { query: d, limit: 5 }));
      for (const w of WRAPS) {
        const q = w(d);
        const got = await searchRestaurants(actor, { query: q, limit: 5 });
        if (key(got) !== bare || Object.keys((got.applied as { read_as?: object }).read_as ?? {}).length) wrong.push(q);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("'khana' on its own or with a cuisine finds food", async () => {
    const [u] = await db.insert(schema.users).values({ email: `hk-${crypto.randomUUID()}@test.local`, name: "K", diet: "veg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    for (const q of ["khana", "veg khana", "healthy khana", "south indian khana"]) {
      expect((await searchRestaurants(actor, { query: q, limit: 5 })).restaurants.length, q).toBeGreaterThan(0);
    }
  });
});
