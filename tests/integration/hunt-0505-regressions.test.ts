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

describe("structured allergen values an assistant may send", () => {
  it.each([
    ["Fish (salmon, tuna)", ["fish"]], ["Eggs (whites, yolks)", ["egg"]], ["Gluten (wheat, rye)", ["gluten"]], ["Milk (lactose, casein)", ["dairy"]], ["Tree nuts (cashew, almond)", ["tree_nut"]],
    ["dairy (lactose intolerant, not allergic)", ["dairy"]], ["Soy (soy sauce, tofu)", ["soy"]], ["nuts (peanut, almond); shellfish", ["peanut", "shellfish", "tree_nut"]],
    ["Egg white", ["egg"]], ["Wheat flour", ["gluten"]], ["Milk protein", ["dairy"]], ["Cow's milk", ["dairy"]], ["Soy lecithin", ["soy"]], ["Anaphylaxis to peanuts", ["peanut"]], ["Gluten-free diet", ["gluten"]], ["Allergic to: eggs, milk", ["dairy", "egg"]],
    // A named food in an allergy field is avoided even after "not" (the safe reading).
    ["fish, not shellfish", ["fish", "shellfish"]], ["not eggs, only peanuts", ["egg", "peanut"]], ["Peanut (severe), Tree nut (mild)", ["peanut", "tree_nut"]],
  ] as const)("%s → %j", (v, want) => expect(normaliseAllergens([v])).toEqual([...want]));
  it.each(["No known allergies", "NKDA", "None known", "not applicable", "None, but avoid spicy", "N/A"])("%s → none", (v) => expect(normaliseAllergens([v])).toEqual([]));
  it("a dish name is never an allergen by one of its words", () => expect(normaliseAllergens(["paneer tikka"])).toEqual(["paneer_tikka"]));
});

describe("severity notes and lists in chat", () => {
  it.each([
    ["peanuts (severe)", ["peanut"]], ["eggs (anaphylactic)", ["egg"]], ["peanut (severe), dairy", ["dairy", "peanut"]], ["biryani, peanuts (severe)", ["peanut"]], ["allergic to peanuts (severe), dairy and eggs", ["dairy", "egg", "peanut"]],
    ["peanut (severe) and paneer tikka", ["peanut"]], ["peanuts (severe) and egg fried rice", ["peanut"]], ["peanut allergy and paneer tikka", ["peanut"]], ["peanut allergy, dairy", ["dairy", "peanut"]], ["peanut allergy, egg biryani", ["peanut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
});

describe("answers to the allergy question", () => {
  const q = "Any food allergies?";
  it.each([
    ["milk, tree nuts", ["dairy", "tree_nut"]], ["eggs, tree nuts", ["egg", "tree_nut"]], ["milk, tree nuts, eggs", ["dairy", "egg", "tree_nut"]], ["peanuts and eggs, also biryani", ["egg", "peanut"]], ["milk and eggs, biryani for two", ["dairy", "egg"]],
    ["peanuts (severe), eggs", ["egg", "peanut"]], ["dairy (mild), eggs", ["dairy", "egg"]],
  ] as const)("%j → %j", (t, want) => expect([...(limitsFromTurn(t, q).avoidAllergens ?? [])].sort()).toEqual([...want]));
  it.each(["paneer", "butter", "eggs", "milk"])("'%s' after 'Added Masala Dosa. Anything else I should know?' is an order", (t) => expect(limitsFromTurn(t, "Added Masala Dosa to your cart. Anything else I should know?").avoidAllergens ?? []).toEqual([]));
});

describe("search and picks", () => {
  it.each([["desi butter chicken", "Bengaluru"], ["desi gulab jamun", "Delhi"], ["dosa and fish and chips", "Bengaluru"], ["indo chinese noodles", "Delhi"], ["real hyderabadi biryani", "Hyderabad"]] as const)("%s (%s) finds the dish", async (q, c) => expect((await search(q, c)).exact_matches).toBeGreaterThan(0));
  it("'dosa and fish and chips' names chips as missing", async () => expect((await search("dosa and fish and chips", "Bengaluru")).not_on_any_menu).toContain("chips"));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each(["not the first", "except the first", "the first one was too expensive"])("'%s' picks nothing", (t) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])).toBeUndefined());
});
