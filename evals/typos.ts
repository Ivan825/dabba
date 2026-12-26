/**
 * Typo benchmark: for every distinct dish name in the dataset, make one random typo
 * (drop, swap, double or substitute a letter in a word of 4+ letters) and search for it in the
 * dish's own city. Counts whether the intended dish is the top result (top-1) or among the top 5.
 * Deterministic (seeded). Also runs a list of common Indian spelling variants.
 *
 *   pnpm typos
 */
import { writeFileSync } from "node:fs";
import { pool } from "../src/db";
import { loadCatalogue, searchRestaurants } from "../src/lib/commerce/catalogue";
import { defaultAddress, type City } from "../src/lib/geo";

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

function typo(word: string): string {
  const i = 1 + Math.floor(rand() * (word.length - 2));
  switch (Math.floor(rand() * 4)) {
    case 0: return word.slice(0, i) + word.slice(i + 1); // drop
    case 1: return word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2); // swap
    case 2: return word.slice(0, i) + word[i] + word.slice(i); // double
    default: return word.slice(0, i) + pick("aeiounrst".split("")) + word.slice(i + 1); // substitute
  }
}

const VARIANTS: [string, string][] = [
  ["panner tikka", "Paneer Tikka"], ["biriyani", "Biryani"], ["chiken biryani", "Chicken Biryani"], ["masla dosa", "Masala Dosa"],
  ["gulab jamoon", "Gulab Jamun"], ["idly sambar", "Idli Sambar"], ["daal makhni", "Dal Makhani"], ["chole bature", "Chole Bhature"],
  ["pav bhaaji", "Pav Bhaji"], ["vada paav", "Vada Pav"], ["rasmalayi", "Rasmalai"], ["schezwan noodels", "Schezwan"],
  // Regional spellings, short-word typos and Hindi names (27 Dec).
  ["pav bahji", "Pav Bhaji"], ["dosai", "Dosa"], ["masala dosai", "Masala Dosa"], ["vadai", "Vada"], ["chikan biryani", "Chicken Biryani"], ["dahl makhani", "Dal Makhani"],
  ["aloo prantha", "Aloo Paratha"], ["vada pao", "Vada Pav"], ["pao bhaji", "Pav Bhaji"], ["anda biryani", "Egg Biryani"], ["gosht biryani", "Mutton Biryani"], ["ras malai", "Rasmalai"],
];

async function main() {
  const cat = await loadCatalogue();
  const byName = new Map<string, { city: City }>();
  for (const d of cat.dishes.values()) {
    const base = d.name.replace(/\s*\((Regular|Large|Combo|Special)\)\s*$/, "");
    if (!byName.has(base)) byName.set(base, { city: cat.restaurants.get(d.restaurantId)!.city as City });
  }
  let top1 = 0;
  let top5 = 0;
  const misses: string[] = [];
  for (const [name, { city }] of byName) {
    const words = name.split(" ");
    const idx = words.map((w, i) => (w.length >= 4 ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) continue;
    const at = pick(idx);
    const q = words.map((w, i) => (i === at ? typo(w) : w)).join(" ");
    const res = await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) }, { query: q, limit: 5, include_closed: true });
    const names = res.restaurants.flatMap((r) => r.top_dishes.map((d) => d.name.replace(/\s*\((Regular|Large|Combo|Special)\)\s*$/, "")));
    if (names[0] === name) top1++;
    if (names.slice(0, 5).includes(name) || res.restaurants.slice(0, 5).some((r) => r.top_dishes.some((d) => d.name.startsWith(name)))) top5++;
    else misses.push(`${q} → wanted ${name}`);
  }
  let variants = 0;
  for (const [q, want] of VARIANTS) {
    // Search in a city that actually serves the dish.
    const home = [...cat.dishes.values()].find((d) => d.name.toLowerCase().includes(want.toLowerCase()));
    const city = (home ? cat.restaurants.get(home.restaurantId)!.city : "Mumbai") as City;
    if (!home) {
      misses.push(`variant "${q}": ${want} is not in the dataset`);
      continue;
    }
    const res = await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) }, { query: q, limit: 5, include_closed: true });
    if (res.restaurants.some((r) => r.top_dishes.some((d) => d.name.toLowerCase().includes(want.toLowerCase())))) variants++;
    else misses.push(`variant "${q}" → wanted ${want}`);
  }
  const n = byName.size;
  const summary = { dish_names: n, top1: `${((top1 / n) * 100).toFixed(1)}%`, top5: `${((top5 / n) * 100).toFixed(1)}%`, spelling_variants: `${variants}/${VARIANTS.length}` };
  console.log(summary);
  console.log(misses.slice(0, 15).join("\n"));
  writeFileSync("evals/results/typos.json", JSON.stringify({ ran_at: new Date().toISOString(), summary, misses }, null, 2) + "\n");
  await pool.end();
}
void main();
