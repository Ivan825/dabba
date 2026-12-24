import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { forgetPreferences, setDislikes } from "@/lib/commerce/preferences";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("foods you'd rather not have", () => {
  it("rank last in search, are never hidden when asked for, and survive 'forget what Genie learned'", async () => {
    const [u] = await db.insert(schema.users).values({ email: `dl-${crypto.randomUUID()}@test.local`, name: "D", diet: "veg", allergens: [], preferences: { spiceComfort: 3 }, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    expect((await setDislikes((await loadActor(u.id))!, ["Paneer", "x", "paneer"])).dislikes).toEqual(["paneer"]);
    const actor = (await loadActor(u.id))!;
    const general = await searchRestaurants(actor, { cuisine: "North Indian", limit: 20 });
    for (const r of general.restaurants) {
      const names = r.top_dishes.map((d) => d.name.toLowerCase());
      const firstPaneer = names.findIndex((n) => n.includes("paneer"));
      const lastOther = names.map((n, i) => (n.includes("paneer") ? -1 : i)).reduce((a, b) => Math.max(a, b), -1);
      if (firstPaneer >= 0 && lastOther >= 0) expect(firstPaneer).toBeGreaterThan(lastOther);
    }
    const asked = await searchRestaurants(actor, { query: "paneer", limit: 5 });
    expect(asked.restaurants.flatMap((r) => r.top_dishes).some((d) => /paneer/i.test(d.name))).toBe(true);
    await forgetPreferences(actor);
    expect((await loadActor(u.id))!.preferences).toEqual({ dislikes: ["paneer"] });
  });
});
