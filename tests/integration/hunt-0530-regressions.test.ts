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
type R = { exact_matches?: number; not_on_any_menu?: string[] };
const search = async (q: string, city: City) => (await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) } as never, { query: q, limit: 4 } as never)) as unknown as R;
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();
const turn = (t: string, r: string) => [...(limitsFromTurn(t, r).avoidAllergens ?? [])].sort();

describe("follow-up allergy answers are never dropped", () => {
  it.each([
    ["eggs", "Got it. Anything else I should know?", ["egg"]], ["eggs too", "Got it. Anything else I should know?", ["egg"]], ["eggs", "Got it, nothing with peanuts. Anything else I should know?", ["egg"]],
    ["milk", "Peanuts are off the list. Anything else I should know?", ["dairy"]], ["prawns", "Okay, peanut-free it is. Anything else I should know?", ["shellfish"]], ["eggs and milk", "Anything else I should know before I order?", ["dairy", "egg"]],
    ["milk (mild)", "Anything else I should know before I order?", ["dairy"]], ["eggs - severe", "Anything else I should know before I order?", ["egg"]],
    ["eggs, milk, dosa", "Any food allergies?", ["dairy", "egg"]], ["eggs (severe); milk", "Any food allergies?", ["dairy", "egg"]], ["not sure, maybe dairy", "Any food allergies?", ["dairy"]], ["peanuts (epipen)", "Any food allergies?", ["peanut"]],
  ] as const)("%j after %j → %j", (t, r, want) => expect(turn(t, r)).toEqual([...want]));
  it.each(["paneer", "eggs"])("'%s' right after 'Added Masala Dosa…' is an order", (t) => expect(turn(t, "Added Masala Dosa to your cart. Anything else I should know?")).toEqual([]));
});

describe("'no X (allergy)' with a dish after it", () => {
  it.each([
    ["no egg (allergy) and paneer tikka", ["egg"]], ["no eggs (allergy) and butter chicken", ["egg"]], ["no peanut (allergy) and egg fried rice", ["peanut"]], ["no egg (severe) and paneer tikka", ["egg"]], ["without egg (allergy) and paneer tikka", ["egg"]],
    ["no shellfish (allergy) and fish curry", ["shellfish"]], ["no milk (allergy) and egg curry", ["dairy"]], ["no peanuts (allergy) and no dairy (allergy)", ["dairy", "peanut"]], ["allergic to peanuts, dairy (mild) and eggs", ["dairy", "egg", "peanut"]], ["peanuts (mild), dairy (severe)", ["dairy", "peanut"]], ["peanuts (deadly)", ["peanut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
});

describe("structured values", () => {
  it.each([["not peanuts, not dairy", ["dairy", "peanut"]], ["no peanuts, not dairy either", ["dairy", "peanut"]], ["peanuts (severe, dairy", ["dairy", "peanut"]], ["only allergy is peanuts", ["peanut"]], ["nothing except peanuts", ["peanut"]], ["no allergies except peanuts", ["peanut"]], ["peanuts, but also dairy", ["dairy", "peanut"]], ["peanuts, dairy too", ["dairy", "peanut"]], ["None, but peanuts", ["peanut"]]] as const)("%s → %j", (v, want) => expect(normaliseAllergens([v])).toEqual([...want]));
});

describe("search and picks", () => {
  it.each([["jeera rice and butter chicken", "Delhi"], ["rice and butter chicken", "Delhi"], ["egg fried rice and butter naan", "Delhi"]] as const)("'%s' still finds dishes (no false compound)", async (q, c) => expect((await search(q, c)).exact_matches).toBeGreaterThan(0));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each([["the first one is fine", "Masala Dosa"], ["first is good", "Masala Dosa"], ["the third is fine", "Medu Vada"], ["the last one is good", "Medu Vada"]] as const)("'%s' picks %s", (t, d) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names).toEqual([d]));
});
