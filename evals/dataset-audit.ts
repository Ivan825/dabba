/**
 * Audit the challenge dataset's labels against dish names.
 *
 *   pnpm audit:data
 *
 * Every safety filter trusts the allergen labels, so this looks for dishes whose name implies an
 * allergen the label doesn't list (the same rules as mayContain() in src/lib/safety.ts, which
 * already treats those as allergens), and for diet labels that disagree with the name.
 */
import { readFileSync } from "node:fs";
import { mayContain } from "../src/lib/safety";

type Row = { id: string; name: string; veg_type: string; jain_friendly: boolean; allergens: string[] };

export function auditDishes(dishes: Row[]) {
  const implied = new Map<string, { allergen: string; because: string; ids: string[] }>();
  for (const d of dishes) {
    for (const m of mayContain(d)) {
      const base = d.name.replace(/\s*\(.*\)$/, "");
      const key = `${base}|${m.allergen}`;
      const e = implied.get(key) ?? { allergen: m.allergen, because: m.because, ids: [] };
      e.ids.push(d.id);
      implied.set(key, e);
    }
  }
  const MEAT = /\b(chicken|mutton|lamb|fish|prawns?|shrimp|crab|keema|beef|pork|meat)\b/i;
  const meatNotNonveg = dishes.filter((d) => MEAT.test(d.name) && d.veg_type !== "nonveg").map((d) => d.id);
  const eggMarkedVeg = dishes.filter((d) => /\b(eggs?|omelette)\b/i.test(d.name) && d.veg_type === "veg").map((d) => d.id);
  return {
    impliedNotLabelled: [...implied.entries()].map(([k, v]) => ({ dish: k.split("|")[0], ...v, count: v.ids.length })),
    meatNotNonveg,
    eggMarkedVeg,
  };
}

if (process.argv[1]?.endsWith("dataset-audit.ts")) {
  const dishes = JSON.parse(readFileSync("data/dishes.json", "utf8")) as Row[];
  const a = auditDishes(dishes);
  console.log(`${dishes.length} dishes audited.`);
  for (const x of a.impliedNotLabelled) console.log(`- ${x.dish}: name implies ${x.allergen} (${x.because}), label doesn't list it · ${x.count} dishes, e.g. ${x.ids.slice(0, 3).join(", ")}`);
  console.log(`- meat in the name but not marked non-veg: ${a.meatNotNonveg.length}`);
  console.log(`- egg in the name but marked veg: ${a.eggMarkedVeg.length}`);
}
