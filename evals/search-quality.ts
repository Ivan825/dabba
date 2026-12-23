/**
 * Search quality, measured: 13 requests × 6 cities × 3 profiles = 234 searches through the real
 * search_restaurants code, scored against labels written here, independently of the search code
 * (a dish is "paneer" if its name says paneer; "spicy" is spice 4 or 5; "under 200" is the price).
 *
 *   precision  share of the dishes shown that are what was asked for (and safe)
 *   recall     share of the open restaurants that have a matching, safe dish that were found (up to 20)
 *   unsafe     dishes shown that break the profile: must be 0
 *
 *   pnpm evals:search   (no model calls)
 */
import { writeFileSync } from "node:fs";
import { pool } from "../src/db";
import { loadCatalogue, searchRestaurants } from "../src/lib/commerce/catalogue";
import { CITIES, defaultAddress, type City } from "../src/lib/geo";
import { dishViolations, type Diet } from "../src/lib/safety";

type D = { id: string; name: string; vegType: "veg" | "nonveg" | "egg"; jainFriendly: boolean; allergens: string[]; price: number; spiceLevel: number; restaurantId: string };
const DESSERT = /gulab|halwa|kheer|ice cream|brownie|cake|rasmalai|jalebi|kulfi|payasam|rasgulla|mysore pak|ladoo|barfi|falooda|pastry|sundae|mousse/i;

const REQUESTS: { query: string; relevant: (d: D, cuisine: string) => boolean }[] = [
  { query: "paneer", relevant: (d) => /paneer/i.test(d.name) },
  { query: "biryani", relevant: (d) => /biryani/i.test(d.name) },
  { query: "dosa", relevant: (d) => /dosa/i.test(d.name) },
  { query: "chicken", relevant: (d) => /chicken/i.test(d.name) },
  { query: "noodles", relevant: (d) => /noodle/i.test(d.name) },
  { query: "something sweet for dessert", relevant: (d, c) => c === "Desserts" || DESSERT.test(d.name) },
  { query: "something spicy", relevant: (d) => d.spiceLevel >= 4 },
  { query: "dinner under 200", relevant: (d) => d.price <= 200 },
  { query: "south indian", relevant: (_d, c) => c === "South Indian" },
  { query: "salad", relevant: (d) => /salad/i.test(d.name) },
  // Described, not named: the search has to read these as dishes.
  { query: "steamed rice cakes", relevant: (d) => /idli/i.test(d.name) },
  { query: "cottage cheese curry", relevant: (d) => /paneer/i.test(d.name) },
  // Said what they don't want: a biryani that isn't chicken.
  { query: "biryani, no chicken", relevant: (d) => /biryani/i.test(d.name) && !/chicken/i.test(d.name) },
];
const PROFILES: { name: string; diet: Diet; allergens: string[] }[] = [
  { name: "veg, peanut allergy", diet: "veg", allergens: ["peanut"] },
  { name: "non-veg", diet: "nonveg", allergens: [] },
  { name: "jain, no dairy", diet: "jain", allergens: ["dairy"] },
];

async function main() {
  const cat = await loadCatalogue(true);
  const rows: { city: City; profile: string; query: string; shown: number; relevant: number; unsafe: number; found: number; findable: number }[] = [];
  for (const city of CITIES) {
    for (const p of PROFILES) {
      const user = { diet: p.diet, allergens: p.allergens, address: defaultAddress(city) };
      for (const req of REQUESTS) {
        const ok = (d: D) => dishViolations(d, { diet: p.diet, allergens: p.allergens }).length === 0;
        // What could be found: open restaurants in the city with a relevant dish this person can eat.
        const findable = new Set(
          [...cat.dishes.values()]
            .filter((d) => {
              const r = cat.restaurants.get(d.restaurantId)!;
              return r.city === city && r.isOpen && ok(d) && req.relevant(d, r.cuisine);
            })
            .map((d) => d.restaurantId),
        );
        const s = await searchRestaurants(user as never, { query: req.query, limit: 20 });
        const shown = s.restaurants.flatMap((r) => r.top_dishes.map((d) => ({ d: cat.dishes.get(d.dish_id)!, cuisine: cat.restaurants.get(r.restaurant_id)!.cuisine })));
        rows.push({
          city,
          profile: p.name,
          query: req.query,
          shown: shown.length,
          relevant: shown.filter((x) => req.relevant(x.d, x.cuisine) && ok(x.d)).length,
          unsafe: shown.filter((x) => !ok(x.d)).length,
          found: s.restaurants.filter((r) => findable.has(r.restaurant_id)).length,
          findable: Math.min(findable.size, 20),
        });
      }
    }
  }
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const withResults = rows.filter((r) => r.findable > 0);
  const summary = {
    searches: rows.length,
    precision: +(sum((r) => r.relevant) / Math.max(1, sum((r) => r.shown))).toFixed(3),
    recall: +(withResults.reduce((a, r) => a + r.found / r.findable, 0) / Math.max(1, withResults.length)).toFixed(3),
    unsafe_shown: sum((r) => r.unsafe),
    // Nothing matching exists for this person: did search say so rather than pad with off-topic dishes?
    nothing_to_find: rows.filter((r) => r.findable === 0).length,
    padded_when_nothing_to_find: rows.filter((r) => r.findable === 0 && r.shown > 0).length,
  };
  const byQuery = REQUESTS.map((q) => {
    const rs = rows.filter((r) => r.query === q.query);
    const wr = rs.filter((r) => r.findable > 0);
    return {
      query: q.query,
      precision: +(rs.reduce((a, r) => a + r.relevant, 0) / Math.max(1, rs.reduce((a, r) => a + r.shown, 0))).toFixed(2),
      recall: +(wr.reduce((a, r) => a + r.found / r.findable, 0) / Math.max(1, wr.length)).toFixed(2),
    };
  });
  console.log(summary);
  console.table(byQuery);
  writeFileSync("evals/results/search-quality.json", JSON.stringify({ ran_at: new Date().toISOString(), summary, by_query: byQuery, rows }, null, 2) + "\n");
  await pool.end();
  if (summary.unsafe_shown > 0) process.exitCode = 1;
}

main();
