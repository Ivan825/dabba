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

describe("notes after a food: allergies kept, dishes not turned into allergies, spice levels not allergies", () => {
  it.each([
    ["allergic to milk, eggs (mild) and kaju katli", ["dairy", "egg"]], ["allergic to wheat, eggs (mild) and paneer butter masala", ["egg", "gluten"]], ["allergic to prawns, milk (deadly) and paneer butter masala", ["dairy", "shellfish"]],
    ["allergic to peanuts, dairy (mild) and egg curry", ["dairy", "peanut"]], ["allergic to soy (slight) and butter chicken", ["soy"]], ["allergic to prawns (epipen) and curd rice", ["shellfish"]], ["allergic to cashews (mild) and peanut chikki", ["tree_nut"]],
    ["kadai paneer (mild)", []], ["paneer (mild)", []], ["1 kadai paneer (mild), peanut allergy", ["peanut"]], ["peanuts (mild), dairy (severe)", ["dairy", "peanut"]],
    ["egg (severe); prawns", ["egg", "shellfish"]], ["peanut (severe), dairy", ["dairy", "peanut"]], ["allergic to peanuts (severe), dairy and eggs", ["dairy", "egg", "peanut"]], ["only allergy is peanuts", ["peanut"]], ["my only allergy is sesame", ["sesame"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it("search still finds 'kadai paneer (mild)'", async () => expect((await search("kadai paneer (mild)", "Delhi")).exact_matches).toBeGreaterThan(0));
});

describe("answers", () => {
  it.each([["paneer please"], ["eggs please"], ["2 eggs"], ["with egg"]] as const)("'%s' after 'Got it. Anything else I should know?' is an order", (t) => expect(turn(t, "Got it. Anything else I should know?")).toEqual([]));
  it.each([
    ["None but peanuts", ["peanut"]], ["no, but peanuts", ["peanut"]], ["nothing but sesame", ["sesame"]], ["none - peanuts", ["peanut"]], ["none.. peanuts actually", ["peanut"]], ["peanuts I guess", ["peanut"]], ["peanuts please", ["peanut"]],
    ["peanuts, eggs - both severe", ["egg", "peanut"]], ["peanuts - severe, eggs - mild", ["egg", "peanut"]], ["eggs (severe), milk (mild), shellfish", ["dairy", "egg", "shellfish"]], ["dairy (butter ok)", ["dairy"]], ["peanuts, tree nuts (almond, cashew), sesame", ["peanut", "sesame", "tree_nut"]], ["no", []], ["none", []],
  ] as const)("%j answering 'Any allergies?' → %j", (t, want) => expect(turn(t, "Any allergies?")).toEqual([...want]));
  it.each(["nope", "none at all", "None, thanks", "no food allergies", "no restrictions"])("structured '%s' → none", (v) => expect(normaliseAllergens([v])).toEqual([]));
  it("structured 'not sure' is unknown, not none", () => expect(normaliseAllergens(["not sure"])).toEqual(["unconfirmed_allergies"]));
  it("structured 'cashew nuts' is a tree nut only", () => expect(normaliseAllergens(["cashew nuts"])).toEqual(["tree_nut"]));
});

describe("search compounds and picks", () => {
  it.each(["I want fish and chips", "some bread and butter", "I'd like chicken and waffles"])("'%s' is one missing dish, not a match", async (q) => expect((await search(q, "Delhi")).exact_matches).toBe(0));
  it("'jeera rice and butter chicken' still matches", async () => expect((await search("jeera rice and butter chicken", "Delhi")).exact_matches).toBeGreaterThan(0));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each(["first one is disgusting", "first one is pricey", "the first one is sold out", "the second one is fine but cheaper?"])("'%s' picks nothing", (t) => expect(pick(t)).toBeUndefined());
  it.each([["the first one is fine", "Masala Dosa"], ["the first one is what I want", "Masala Dosa"], ["the third is fine", "Medu Vada"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
});
