import { describe, expect, it } from "vitest";
import { admitsUnnamedAllergy, headcount, headcountChange, isAffirmative, limitsFromMessage, limitsFromTurn, referencedOption, statedQuantity } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";
const sorted = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

describe("allergens that used to be dropped", () => {
  it.each([["no peanuts no dairy", ["dairy", "peanut"]], ["zero egg zero soy", ["egg", "soy"]], ["no peanuts & no dairy", ["dairy", "peanut"]], ["no peanuts pls", ["peanut"]], ["no nuts ok", ["peanut", "tree_nut"]], ["no egg ji", ["egg"]], ["no fish at any cost", ["fish"]], ["kaju kha nahi sakta", ["tree_nut"]], ["doodh pee nahi sakta", ["dairy"]], ["does it have peanuts? im allergic", ["peanut"]], ["is there peanut in this? I am allergic", ["peanut"]]] as const)("%s → %j", (t, want) => expect(sorted(t)).toEqual([...want].sort()));
  it.each([
    ["Let me know if you have any allergies!", "peanuts", ["peanut"]], ["क्या आपको किसी चीज़ से एलर्जी है?", "मूंगफली", ["peanut"]], ["Anything I should avoid?", "dairy", ["dairy"]], ["Any dietary restrictions?", "egg", ["egg"]],
    ["Any allergies?", "peanuts please", ["peanut"]], ["Any allergies?", "ya dairy", ["dairy"]], ["Any allergies?", "hmm, peanuts", ["peanut"]], ["Any allergies?", "just peanuts thanks", ["peanut"]], ["Any allergies?", "only peanuts bro", ["peanut"]], ["Any allergies?", "peanut wala", ["peanut"]],
  ] as const)("'%s' then '%s'", (q, a, want) => expect(limitsFromTurn(a, q).avoidAllergens).toEqual(want));
  it("two answers in one message", () => {
    expect(limitsFromTurn("peanuts, 300", "Any allergies, and what's your budget?")).toMatchObject({ avoidAllergens: ["peanut"], maxTotal: 300 });
    expect(limitsFromTurn("dairy, 2 people", "Any allergies? Also, how many people?")).toMatchObject({ avoidAllergens: ["dairy"], people: 2 });
    expect(limitsFromTurn("veg, peanuts", "Any allergies or diet?")).toMatchObject({ avoidAllergens: ["peanut"], diet: "veg" });
    expect(limitsFromTurn("jain and dairy", "Any allergies or diet?")).toMatchObject({ avoidAllergens: ["dairy"], diet: "jain" });
  });
});

describe("a dish before '<allergen> allergy' stays the dish", () => {
  it.each([["chicken, peanut allergy", ["peanut"], "chicken"], ["paneer, peanut allergy", ["peanut"], "paneer"], ["rasmalai, nut allergy", ["peanut", "tree_nut"], "rasmalai"], ["dal makhani, gluten allergy", ["gluten"], "dal"]] as const)("%s", (t, want, tok) => {
    expect(sorted(t)).toEqual([...want].sort());
    expect(interpretQuery(t, {}).tokens).toContain(tok);
  });
  it.each([["milk, peanut allergy", ["dairy", "peanut"]], ["peanuts, dairy allergy", ["dairy", "peanut"]], ["mushroom and brinjal allergy", ["brinjal", "mushroom"]]] as const)("an allergen list stays a list: %s", (t, want) => expect(sorted(t)).toEqual([...want].sort()));
});

describe("questions keep the dish asked about", () => {
  it.each([["do you have masala dosa?", "masala"], ["got any masala dosa?", "masala"], ["any masala dosa without onion?", "masala"], ["is the dal makhani not spicy?", "makhani"], ["how spicy is the dal makhani?", "makhani"], ["kya dal makhani teekha hai?", "makhani"]] as const)("%s", (t, tok) => {
    expect(interpretQuery(t, {}).tokens).toContain(tok);
    const l = limitsFromMessage(t);
    expect(l.maxSpice).toBeUndefined();
    expect(l.minSpice ?? 1).toBe(1);
  });
});

describe("smaller forms", () => {
  it.each(["ok bro", "yes sir", "go", "हाँ भेज दो"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["no bro", "yes, pay with cod"])("%s is not", (t) => expect(isAffirmative(t)).toBe(false));
  it.each([["make it 500 instead of 300", 500], ["not 300, 500", 500], ["500 not 300", 500]] as const)("%s → ₹%i", (t, n) => expect(limitsFromMessage(t).maxTotal).toBe(n));
  it("'the order is cancelled' is no one leaving", () => expect(headcountChange("the order is cancelled")).toBeUndefined());
  it.each([["2 or 3 people", undefined], ["table for 4", 4], ["4 pax", 4], ["चार लोग", 4]] as const)("headcount %s", (t, n) => expect(headcount(t)).toBe(n));
  it.each([["masala dosa 2", 2], ["masala dosa - 2", 2]] as const)("%s → %i", (t, n) => expect(statedQuantity(t, "Masala Dosa")).toBe(n));
  it("'biryani for 2' is two people, not two biryanis", () => expect(statedQuantity("biryani for 2", "Chicken Biryani")).toBeUndefined());
  it.each(["option 2", "number 2", "#2"])("%s → the second dish", (t) => expect(referencedOption(t, "1. Masala Dosa 2. Mysore Masala Dosa", ["Masala Dosa", "Mysore Masala Dosa"])?.name).toBe("Mysore Masala Dosa"));
  it("a question naming the food with 'I'm allergic' is no unnamed hold (the food is named)", () => expect(admitsUnnamedAllergy("does it have peanuts? im allergic")).toBe(false));
});
