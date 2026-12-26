import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress, type City } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

const search = async (q: string, city: City) => (await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) }, { query: q, limit: 3 })) as unknown as { exact_matches?: number; not_on_any_menu?: string[]; restaurants: { top_dishes: { name: string }[] }[]; applied?: { max_price?: number } };

/** Ordinary wording around a dish (places, requests, Hindi price words, an allergy) never hides it. */
describe("everyday wording around a dish", () => {
  it.each([
    ["pav bhaji 300 tak", "Mumbai"], ["pav bhaji 300 ke andar", "Mumbai"], ["pav bhaji 300 budget", "Mumbai"], ["pav bhaji 250 only", "Mumbai"], ["pav bhaji 300 se kam", "Mumbai"], ["pav bhaji 200-300", "Mumbai"],
    ["chicken biryani 2 nos", "Hyderabad"], ["pav bhaji in mumbai", "Mumbai"], ["biryani in hyderabad", "Hyderabad"], ["dosa in indiranagar", "Bengaluru"], ["looking for pav bhaji", "Mumbai"],
    ["where can i get dosa", "Bengaluru"], ["dosa right now", "Bengaluru"], ["biryani for my parents", "Hyderabad"], ["dosa most popular", "Bengaluru"], ["dal makhani less oily", "Delhi"],
    ["biryani restaurant style", "Hyderabad"], ["butter chicken dhaba", "Delhi"], ["dosa options", "Bengaluru"], ["pav bhaji kitne ka hai", "Mumbai"], ["biryani kahan milega", "Hyderabad"],
    ["dosa sabse sasta", "Bengaluru"], ["dal makhani price", "Delhi"], ["biryani for my friends", "Hyderabad"], ["pav bhaji, peanut allergy", "Mumbai"], ["chicken biryani, egg allergy", "Hyderabad"],
    ["paneer butter masala, peanut allergy", "Delhi"], ["butter chicken nut allergy", "Delhi"], ["chicken biryani lactose intolerant", "Hyderabad"], ["no peanuts dosa", "Bengaluru"],
    ["masala dosa 2 plate", "Bengaluru"], ["pav bhaji and gulab jamun", "Mumbai"],
  ] as const)("%s (%s)", async (q, city) => {
    const r = await search(q, city);
    expect(r.not_on_any_menu ?? []).toEqual([]);
    expect(r.exact_matches as number).toBeGreaterThan(0);
  });
  it.each(["pav bhaji 300 tak", "pav bhaji 300 ke andar", "pav bhaji 300 se kam"])("%s applies ₹300", async (q) => expect((await search(q, "Mumbai")).applied?.max_price).toBe(300));
  it.each(["restaurants near me", "which restaurants are open"])("%s reports no missing dish", async (q) => expect((await search(q, "Bengaluru")).not_on_any_menu ?? []).toEqual([]));
});

describe("questions, filler and Devanagari names find the dish", () => {
  it.each([
    ["do you have masala dosa?", "Bengaluru"], ["got any masala dosa?", "Bengaluru"], ["is masala dosa not spicy?", "Bengaluru"], ["is there pav bhaji?", "Mumbai"], ["masala dosa less oil", "Bengaluru"], ["masala dosa kal ke liye", "Bengaluru"],
    ["alu paratha", "Delhi"], ["pau bhaji", "Mumbai"], ["masal dosa", "Bengaluru"], ["zeera rice", "Delhi"], ["I have a peanut allergy, butter chicken please", "Delhi"], ["feel like having biryani", "Hyderabad"],
    ["hey genie, pav bhaji", "Mumbai"], ["could you order dosa for me", "Bengaluru"], ["biryani chalega", "Hyderabad"], ["aaj dosa khane ka mann hai", "Bengaluru"], ["chicken, peanut allergy", "Delhi"],
    ["रसमलाई", "Bengaluru"], ["पानी पूरी", "Mumbai"], ["जीरा राइस", "Delhi"], ["बटर चिकन", "Delhi"], ["पनीर बटर मसाला", "Delhi"],
  ] as const)("%s (%s)", async (q, city) => {
    const r = await search(q, city);
    expect(r.not_on_any_menu ?? []).toEqual([]);
    expect(r.exact_matches as number).toBeGreaterThan(0);
  });
});
