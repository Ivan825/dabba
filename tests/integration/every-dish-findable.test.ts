import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { loadCatalogue, searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress, type City } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

/**
 * Every dish name on the menus, searched in its own city with the phrasings people add around it
 * ("under 500", "for 2", "please", "half plate"), must be found as itself: exact matches > 0 and
 * nothing reported as "on no menu". Guards the search-honesty rules against hiding real dishes.
 */
describe("every dish is findable by its own name", () => {
  it("all dish names × common phrasings", async () => {
    const cat = await loadCatalogue();
    const byName = new Map<string, City>();
    for (const d of cat.dishes.values()) {
      const base = d.name.replace(/\s*\((?:Regular|Large|Combo|Special|[A-Za-z ]+)\)\s*/g, " ").trim();
      const r = cat.restaurants.get(d.restaurantId)!;
      if (r.isOpen && !byName.has(base)) byName.set(base, r.city as City);
    }
    const shapes = (n: string) => [n, `${n} under 500`, `${n} for 2`, `2 ${n} please`, `${n}, half plate`, `${n} chahiye`, `one ${n}`, `please send ${n}`, `${n} for 2 under 1200`, `${n} asap`, `I want ${n}`];
    const misses: string[] = [];
    for (const [name, city] of byName)
      for (const q of shapes(name.toLowerCase())) {
        const r = (await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) }, { query: q, limit: 3 })) as unknown as { exact_matches?: number; not_on_any_menu?: string[] };
        if ((r.not_on_any_menu ?? []).length || r.exact_matches === 0) misses.push(`${q} (${city}): exact ${r.exact_matches}, not_on ${JSON.stringify(r.not_on_any_menu ?? [])}`);
      }
    expect(byName.size).toBeGreaterThan(40);
    expect(misses.slice(0, 10)).toEqual([]);
  }, 300_000);
});
