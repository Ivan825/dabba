import { describe, expect, it } from "vitest";
import { allergenFloor } from "@/lib/commerce/catalogue";
import { limitsFromMessage, limitsFromTurn } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

/** The floor reads only the allergy phrase: an order or a "this is fine" next to it never becomes an allergy. */
describe("orders and 'fine' foods beside an allergy are not allergies", () => {
  it.each([
    "mujhe peanut se allergy hai, paneer chahiye", "moongphali se allergy hai, paneer bhejo", "I'm allergic to peanuts, my wife wants paneer", "allergic to peanuts, I'll have the paneer", "allergic to peanuts, I'd like paneer",
    "allergic to peanuts, paneer do pyaza", "allergic to peanuts, butter garlic prawns", "allergic to peanuts, chicken biryani with extra curd", "peanut allergy, add two boiled eggs", "peanut allergy, so boiled eggs", "peanut allergy, so some cheese",
    "allergic to peanuts, egg dishes are fine", "allergic to peanuts, I eat eggs", "allergic to peanuts, dairy and eggs are fine",
  ])("%s → peanut only (floor)", (t) => expect(allergenFloor(t)).toEqual(["peanut"]));
  it("'mujhe anda se allergy hai, paneer bhejo' → egg only", () => expect(so("mujhe anda se allergy hai, paneer bhejo")).toEqual(["egg"]));
  it.each(["tell me the allergens in paneer", "which allergens does paneer have", "does it have allergens like milk or eggs"])("'%s' asks; it states nothing", (t) => expect(so(t)).toEqual([]));
});

describe("the allergy phrase itself is always read in full", () => {
  it.each([
    ["no rush, my kid is allergic to peanuts", ["peanut"]], ["hope you can help, my kid is allergic to peanuts and milk", ["dairy", "peanut"]], ["not too spicy, my son is allergic to eggs", ["egg"]],
    ["severe: peanuts, sesame", ["peanut", "sesame"]], ["Allergies - cashews - epipen, lactose [severe]", ["dairy", "tree_nut"]], ["allergic to peanuts, dairy, eggs, soy", ["dairy", "egg", "peanut", "soy"]], ["I can't have dairy, eggs or gluten", ["dairy", "egg", "gluten"]],
    ["allergic to peanuts (severe), also milk", ["dairy", "peanut"]], ["allergic to peanuts (severe). Milk too.", ["dairy", "peanut"]], ["milk (mild) allergy", ["dairy"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it("an allergy answer that also orders keeps the allergy: 'peanuts. also add egg fried rice'", () => expect(limitsFromTurn("peanuts. also add egg fried rice", "Any food allergies I should know about?").avoidAllergens ?? []).toContain("peanut"));
});

import { referencedOption } from "@/agent/gates";
describe("questions about an option don't pick it", () => {
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each(["second one is veg right?", "the first one is spicy?", "the second one but cheaper?"])("'%s' picks nothing", (t) => expect(pick(t)).toBeUndefined());
  it.each([["second one, but less spicy?", "Idli Sambar"], ["can I get the second one?", "Idli Sambar"], ["the second one please", "Idli Sambar"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
});
