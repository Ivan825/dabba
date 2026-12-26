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

describe("regional spellings and typos find the dish, with the guess stated", () => {
  it.each([["pav bahji", "Mumbai", /Pav Bhaji/], ["chikan biryani", "Hyderabad", /Chicken Biryani/], ["dosai", "Bengaluru", /Dosa/], ["vadai", "Chennai", /Vada/], ["dahl", "Delhi", /Dal/], ["aloo prantha", "Delhi", /Aloo Paratha/], ["vada pao", "Mumbai", /Vada Pav/], ["pao bhaji", "Mumbai", /Pav Bhaji/]] as const)("%s", async (q, city, dish) => {
    const r = await search(q, city);
    expect(r.restaurants[0].top_dishes[0].name).toMatch(dish);
    expect(Object.keys(r.applied?.read_as ?? {}).length).toBeGreaterThan(0);
    expect(r.not_on_any_menu ?? []).toEqual([]);
  });
});

describe("veg as part of the dish asked for", () => {
  it.each([["vegetarian biryani", "Mumbai"], ["veg roll", "Bengaluru"], ["veg fried rice", "Delhi"]] as const)("%s shows only veg dishes", async (q, city) => {
    const r = (await search(q, city)) as unknown as { restaurants: { top_dishes: { veg_type: string }[] }[] };
    expect(r.restaurants.flatMap((x) => x.top_dishes).every((d) => d.veg_type === "veg")).toBe(true);
  });
});

describe("a dish number no menu has", () => {
  it("'chicken 65' is said to be on no menu, with 0 exact matches", async () => {
    const r = await search("chicken 65", "Hyderabad");
    expect(r.exact_matches).toBe(0);
    expect(r.not_on_any_menu).toContain("chicken 65");
  });
});

describe("a dish name with a word no menu has is reported, never shortened", () => {
  it.each([["mysore pak", "Bengaluru", "pak"], ["sev puri", "Mumbai", "sev"], ["jam roll", "Delhi", "jam"], ["dragon chicken", "Delhi", "dragon"], ["chaas", "Bengaluru", "chaas"], ["tikki", "Delhi", "tikki"], ["soya chaap", "Delhi", "chaap"], ["aam panna", "Delhi", "panna"], ["hot dog", "Delhi", "dog"]] as const)("%s", async (q, city, missing) => {
    const r = await search(q, city);
    expect(r.exact_matches).toBe(0);
    expect(r.not_on_any_menu).toContain(missing);
  });
  it.each([["pav bhaji", "Mumbai"], ["south indian masala dosa", "Bengaluru"], ["egg fried rice", "Delhi"], ["veg hakka noodles", "Delhi"], ["butter chicken", "Delhi"]] as const)("a real dish still counts: %s", async (q, city) => {
    const r = await search(q, city);
    expect(r.exact_matches as number).toBeGreaterThan(0);
    expect(r.not_on_any_menu ?? []).toEqual([]);
  });
});
