/**
 * Exhaustive checks over the whole dataset: every restaurant against every diet and every
 * allergen, and every city × cuisine search. If a single dish anywhere slipped through a rule,
 * one of these cases names it.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { getMenu, loadCatalogue, searchRestaurants, type Restaurant } from "@/lib/commerce/catalogue";
import { CITIES, defaultAddress, type City } from "@/lib/geo";
import { ALLERGENS, DIETS, dietAllows, type Diet } from "@/lib/safety";
import { readFileSync } from "node:fs";

const raw = JSON.parse(readFileSync("data/restaurants.json", "utf8")) as { id: string; city: City }[];
const person = (diet: Diet, allergens: string[], city: City) => ({ diet, allergens, address: defaultAddress(city) });
let restaurants: Restaurant[] = [];

beforeAll(async () => {
  restaurants = [...(await loadCatalogue()).restaurants.values()];
});
afterAll(async () => {
  await pool.end();
});

describe.each(DIETS)("every menu, %s diet", (diet) => {
  it.each(raw.map((r) => [r.id, r.city] as const))("%s (%s) shows only dishes this diet allows", async (id, city) => {
    const m = await getMenu(person(diet, [], city), id, { show_unsafe: true });
    expect(m.dishes.length + m.hidden_unsafe_count).toBe(25);
    for (const d of m.dishes) expect(dietAllows(diet, { vegType: d.veg_type, jainFriendly: d.jain_friendly })).toBe(true);
    for (const d of m.unsafe_dishes ?? []) expect(dietAllows(diet, { vegType: d.veg_type, jainFriendly: d.jain_friendly })).toBe(false);
  });
});

describe.each(ALLERGENS)("every menu, %s allergy", (allergen) => {
  it.each(raw.map((r) => [r.id, r.city] as const))("%s (%s) hides every dish containing it", async (id, city) => {
    const m = await getMenu(person("nonveg", [allergen], city), id);
    for (const d of m.dishes) expect(d.allergens).not.toContain(allergen);
  });
});

const CUISINES = ["North Indian", "South Indian", "Biryani", "Chinese", "Street Food", "Healthy", "Seafood", "Desserts"];
describe.each(CITIES)("search in %s", (city) => {
  it.each(CUISINES)("%s: only open restaurants in the city, only safe dishes, ETA = prep + travel", async (cuisine) => {
    const res = await searchRestaurants(person("veg", ["dairy"], city), { cuisine, limit: 20 });
    for (const r of res.restaurants) {
      expect(r.city).toBe(city);
      expect(r.cuisine).toBe(cuisine);
      expect(r.is_open).toBe(true);
      for (const d of r.top_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("dairy");
        expect(d.eta_minutes).toBe(d.prep_minutes + r.travel_minutes);
      }
    }
    expect(restaurants.length).toBe(120);
  });
});

describe("dishes not sold in the city", () => {
  it("says where they are sold instead of returning a silent nothing", async () => {
    const cat = await loadCatalogue();
    const seafoodCities = new Set([...cat.restaurants.values()].filter((r) => r.cuisine === "Seafood").map((r) => r.city));
    const without = CITIES.find((c) => !seafoodCities.has(c));
    if (!without) return; // every city has seafood in this dataset version
    const res = await searchRestaurants(person("nonveg", [], without), { query: "prawn curry" });
    expect(res.count).toBe(0);
    expect(res.not_sold_here_but_in?.length).toBeGreaterThan(0);
    expect(res.note).toMatch(/not|only/i);
  });
});
