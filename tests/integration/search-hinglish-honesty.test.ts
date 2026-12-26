import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress, type City } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

const search = async (q: string, city: City) => (await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) }, { query: q, limit: 5 })) as unknown as Record<string, unknown> & { restaurants: { top_dishes: { name: string }[] }[]; applied?: { read_as?: Record<string, string> } };

describe("Hindi dish words, read honestly", () => {
  it.each([["anda biryani", "Hyderabad", "egg", /Egg Biryani/], ["gosht biryani", "Hyderabad", "mutton", /Mutton Biryani/], ["machli fry", "Mumbai", "fish", /Fish Fry/], ["jhinga curry", "Mumbai", "prawn", /Prawn Curry/], ["murgh makhani", "Delhi", "butter chicken", /Butter Chicken/], ["ras malai", "Bengaluru", "rasmalai", /Rasmalai/]] as const)("%s in %s", async (q, city, as, dish) => {
    const r = await search(q, city);
    expect(Object.values(r.applied?.read_as ?? {})).toContain(as);
    expect(r.restaurants[0].top_dishes[0].name).toMatch(dish);
  });
});

describe("a food no menu has is said plainly, never swapped", () => {
  it.each([["kheer", "Hyderabad"], ["falooda", "Hyderabad"], ["coffee", "Bengaluru"], ["tea", "Bengaluru"], ["dahi", "Delhi"]] as const)("%s in %s", async (q, city) => {
    const r = await search(q, city);
    expect(r.exact_matches).toBe(0);
    expect(r.not_on_any_menu).toContain(q);
    expect(r.applied?.read_as ?? {}).toEqual({});
  });
});
