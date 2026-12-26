import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { limitsFromMessage, limitsFromTurn, referencedOption } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";
import { defaultAddress, type City } from "@/lib/geo";

process.env.GENIE_MODEL_READER = "0";
afterAll(async () => {
  await pool.end();
});
type R = { exact_matches?: number; not_on_any_menu?: string[]; not_sold_here_but_in?: unknown; restaurants: { top_dishes: { name: string }[] }[] };
const search = async (q: string, city: City, extra: Record<string, unknown> = {}) => (await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) } as never, { query: q, limit: 4, ...extra } as never)) as unknown as R;
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

describe("severity notes never cost an allergen", () => {
  it.each([
    ["peanut allergy (severe) and dairy", ["dairy", "peanut"]], ["shellfish allergy (severe) + egg", ["egg", "shellfish"]], ["peanut allergy [severe] and dairy", ["dairy", "peanut"]], ["peanut allergy, severe, and dairy", ["dairy", "peanut"]],
    ["peanuts (severe) and dairy", ["dairy", "peanut"]], ["peanut allergy (serious) and dairy", ["dairy", "peanut"]], ["no peanuts (allergy)", ["peanut"]], ["no peanuts (allergy) and no dairy (allergy)", ["dairy", "peanut"]],
    ["egg fried rice, shellfish allergy (severe) and egg", ["egg", "shellfish"]], ["no egg no dairy brownie", ["dairy", "egg"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each([[["Allergy (peanut)"], ["peanut"]], [["(peanut)"], ["peanut"]], [["Severe (peanuts)"], ["peanut"]], [["Allergic (dairy)"], ["dairy"]], [["peanuts, dairy"], ["dairy", "peanut"]], [["Peanuts (severe)"], ["peanut"]]] as const)("structured %j → %j", (v, want) => expect(normaliseAllergens([...v])).toEqual([...want]));
});

describe("answers to the allergy question", () => {
  const q = "Any food allergies?";
  it.each(["paneer, butter naan", "paneer, egg curry", "egg, chicken roll", "fish, chicken biryani"])("'%s' is an order, not an allergy", (t) => expect(limitsFromTurn(t, q).avoidAllergens ?? []).toEqual([]));
  it.each([["peanuts but also dairy", ["dairy", "peanut"]], ["gluten, but also soy and egg", ["egg", "gluten", "soy"]], ["peanuts, dairy, soy, sesame, mustard, egg, wheat, shellfish, fish", ["dairy", "egg", "fish", "gluten", "mustard", "peanut", "sesame", "shellfish", "soy"]]] as const)("%s → %j", (t, want) => expect([...(limitsFromTurn(t, q).avoidAllergens ?? [])].sort()).toEqual([...want]));
  it("'eggs too' after 'anything else I should know?' is egg", () => expect(limitsFromTurn("eggs too", "Got it, no peanuts. Anything else I should know?").avoidAllergens).toEqual(["egg"]));
});

describe("descriptor words never hide a missing dish", () => {
  it.each([["mughlai paratha", "Delhi", "mughlai"], ["crispy chicken", "Delhi", "crispy"], ["plain dosa", "Delhi", "plain"], ["plain rice", "Chennai", "plain"], ["veg mix", "Delhi", "mix"], ["chocolate sunday", "Delhi", "sunday"], ["fish and chips", "Hyderabad", "chips"]] as const)("%s (%s) reports %s", async (q, c, w) => {
    const r = await search(q, c);
    expect(r.not_on_any_menu).toContain(w);
    expect(r.exact_matches).toBe(0);
  });
  it.each([["crispy vada pav", "Mumbai"], ["punjabi butter chicken", "Delhi"], ["gol gappe", "Delhi"]] as const)("%s (%s) is found", async (q, c) => expect((await search(q, c)).exact_matches).toBeGreaterThan(0));
  it("a dessert kitchen named 'Biryani Express' doesn't make biryani 'sold here'", async () => expect((await search("biryani", "Bengaluru", { max_price: 120 })).not_sold_here_but_in).toBeTruthy());
});

describe("picks", () => {
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each(["not the first and second", "first and second were bad"])("'%s' picks nothing", (t) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])).toBeUndefined());
});
