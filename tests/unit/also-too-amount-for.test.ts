import { describe, expect, it } from "vitest";
import { admitsUnnamedAllergy, bareYesTarget, headcount, limitsFromMessage, limitsFromTurn, pickedCount } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";

describe("a second allergen added with also / too / as well / +", () => {
  it.each(["I have a peanut allergy and also dairy", "peanut allergy and dairy too", "allergic to peanuts, and dairy as well", "peanut allergy + dairy", "mujhe peanut allergy hai aur dairy bhi"])("%s → both", (t) => {
    expect([...(limitsFromMessage(t).avoidAllergens ?? [])].sort()).toEqual(["dairy", "peanut"]);
  });
  it("gluten allergy and also peanuts", () => expect([...(limitsFromMessage("gluten allergy and also peanuts").avoidAllergens ?? [])].sort()).toEqual(["gluten", "peanut"]));
  it.each([["dairy too", "dairy"], ["dairy as well", "dairy"], ["oh and soy", "soy"], ["also dairy", "dairy"]] as const)("'%s' after 'Any other allergies?' → %s", (t, code) => {
    expect(limitsFromTurn(t, "Any other allergies?").avoidAllergens).toEqual([code]);
  });
  it.each(["no", "masala dosa"])("'%s' after the question adds nothing", (t) => expect(limitsFromTurn(t, "Any other allergies?").avoidAllergens ?? []).toEqual([]));
});

describe("an amount for a number of people is a total and a headcount", () => {
  it.each([["300 for two", 300, 2], ["1000 for 4", 1000, 4], ["dinner for two in 400", 400, 2], ["500 for 3 of us", 500, 3], ["400 mein do log", 400, 2], ["₹300 for two", 300, 2]] as const)("%s → ₹%i for %i", (t, cap, n) => {
    expect(limitsFromMessage(t).maxTotal).toBe(cap);
    expect(headcount(t)).toBe(n);
  });
  it("'biryani for 2' sets no cap", () => expect(limitsFromMessage("biryani for 2").maxTotal).toBeUndefined());
});

describe("an allergy pointing at a dish holds the order until it's named", () => {
  it.each(["I'm allergic to that", "allergic to this", "isme allergy hai", "he is allergic to it", "wait, I'm allergic to it"])("%s", (t) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
    expect(admitsUnnamedAllergy(t)).toBe(true);
  });
});

describe("a bare yes after several dishes", () => {
  const names = ["Masala Dosa", "Mysore Masala Dosa", "Paneer Tikka"];
  it.each([
    ["yes", "1. Masala Dosa 2. Mysore Masala Dosa, add any?", true], ["haan", "I found Masala Dosa and Mysore Masala Dosa. Want one?", true],
    ["yes", "Masala Dosa (₹120) or Mysore Masala Dosa (₹150). Shall I add the Masala Dosa?", false], ["yes", "Masala Dosa and Mysore Masala Dosa. Add both?", false],
    ["yes", "Shall I add Paneer Tikka?", false], ["the second one", "1. Masala Dosa 2. Mysore Masala Dosa", false],
  ] as const)("%s after %j → asks which: %s", (m, r, ambiguous) => expect(bareYesTarget(m, r, names).ambiguous).toBe(ambiguous));
});

describe("smaller forms", () => {
  it.each([["medium spicy", 2, 3], ["a little spicy", 2, 3], ["too spicy", undefined, 3]] as const)("%s", (t, min, max) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice).toBe(min);
    expect(l.maxSpice).toBe(max);
  });
  it("'yes add 2' sets the count", () => expect(pickedCount("yes add 2")).toBe(2));
});
