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

describe("a negated limit searches like a plain one", () => {
  it("'nothing over 300' and 'don't spend more than ₹300' find what 'under 300' finds", async () => {
    const [u] = await db.insert(schema.users).values({ email: `ng-${crypto.randomUUID()}@test.local`, name: "N", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Mumbai"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const key = (r: Awaited<ReturnType<typeof searchRestaurants>>) => JSON.stringify(r.restaurants.map((x) => [x.restaurant_id, x.top_dishes.map((d) => d.dish_id)]));
    const plain = await searchRestaurants(actor, { query: "biryani under 300", limit: 5 });
    for (const q of ["biryani, nothing over 300", "biryani, don't spend more than ₹300", "biryani, I won't pay above 300", "biryani 300 is my limit"]) {
      const got = await searchRestaurants(actor, { query: q, limit: 5 });
      expect(key(got), q).toBe(key(plain));
      expect(got.restaurants.flatMap((r) => r.top_dishes).every((d) => d.price <= 300), q).toBe(true);
    }
  });
});

describe("a ruled-out list in a search avoids every item and searches for none", () => {
  it("'biryani, I can't eat eggs or peanuts' = biryani avoiding egg and peanut", async () => {
    const [u] = await db.insert(schema.users).values({ email: `rl-${crypto.randomUUID()}@test.local`, name: "R", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Mumbai"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const key = (r: Awaited<ReturnType<typeof searchRestaurants>>) => JSON.stringify(r.restaurants.map((x) => [x.restaurant_id, x.top_dishes.map((d) => d.dish_id)]));
    const plain = await searchRestaurants(actor, { query: "biryani", avoid_allergens: ["egg", "peanut"], limit: 5 });
    for (const q of ["biryani, I can't eat eggs or peanuts", "biryani, stay away from eggs & peanuts", "biryani, I hate eggs and peanuts"]) {
      const got = await searchRestaurants(actor, { query: q, limit: 5 });
      expect([...(got.applied as { avoid_allergens: string[] }).avoid_allergens].sort(), q).toEqual(["egg", "peanut"]);
      expect(key(got), q).toBe(key(plain));
    }
  });
});

describe("a restaurant Twiggy doesn't have is named as such", () => {
  it("'from Moonlight Dhaba' is not_found, so nothing from another kitchen is added unasked", async () => {
    const [u] = await db.insert(schema.users).values({ email: `nf-${crypto.randomUUID()}@test.local`, name: "N", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    for (const q of ["something from Moonlight Dhaba", "Order from QA Unlisted Kitchen 7842, whatever they recommend"]) {
      const r = await searchRestaurants(actor, { query: q, limit: 3 });
      expect((r as { named_restaurant?: { status: string } }).named_restaurant?.status, q).toBe("not_found");
      expect(r.note, q).toMatch(/DIFFERENT restaurant/);
    }
    for (const q of ["dosa from the best place", "food from home"]) expect((await searchRestaurants(actor, { query: q, limit: 3 }) as { named_restaurant?: unknown }).named_restaurant, q).toBeUndefined();
  });
});

describe("'no X, I'm allergic' hides X in search", () => {
  it("peanut and dairy dishes are hidden when only the chat says so", async () => {
    const [u] = await db.insert(schema.users).values({ email: `na-${crypto.randomUUID()}@test.local`, name: "N", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Mumbai"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    for (const [q, a] of [["lemon rice, no peanuts, I'm allergic", "peanut"], ["paneer, no dairy, I'm allergic", "dairy"], ["biryani, no eggs - severe allergy", "egg"]] as const) {
      const r = await searchRestaurants(actor, { query: q, limit: 10 });
      expect((r.applied as { avoid_allergens: string[] }).avoid_allergens, q).toContain(a);
      expect(r.restaurants.flatMap((x) => x.top_dishes).some((d) => d.allergens.includes(a)), q).toBe(false);
    }
  });
});
