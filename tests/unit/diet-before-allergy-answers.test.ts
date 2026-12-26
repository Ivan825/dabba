import { describe, expect, it } from "vitest";
import { headcount, isAffirmative, limitsFromMessage, limitsFromTurn, statedQuantity } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";

describe("a diet or dish before an allergy is kept", () => {
  it.each([["veg only, peanut allergy", "veg", "peanut"], ["i'm vegetarian, egg allergy", "veg", "egg"], ["jain food, egg allergy", "jain", "egg"], ["main shakahari hoon, egg allergy", "veg", "egg"], ["vegetarian, nut allergy", "veg", "peanut"]] as const)("%s", (t, diet, a) => {
    const l = limitsFromMessage(t);
    expect(l.diet).toBe(diet);
    expect(l.avoidAllergens).toContain(a);
  });
});

describe("'no <allergen> <dish>' is an allergy and a dish", () => {
  it.each([["no peanuts dosa", "peanut"], ["no dairy paneer tikka", "dairy"], ["no gluten pizza please", "gluten"], ["without dairy dal makhani", "dairy"], ["no peanuts masala dosa under 200", "peanut"]] as const)("%s → %s", (t, a) => expect(limitsFromMessage(t).avoidAllergens).toEqual([a]));
  it.each([["no peanuts and dairy", ["dairy", "peanut"]], ["no peanuts please", ["peanut"]]] as const)("%s", (t, want) => expect([...(limitsFromMessage(t).avoidAllergens ?? [])].sort()).toEqual([...want].sort()));
});

describe("answers and amounts with filler", () => {
  it.each([["peanuts for my son", "peanut"], ["only my daughter, eggs", "egg"], ["peanut (mild)", "peanut"]] as const)("'%s' answering the allergy question", (t, a) => expect(limitsFromTurn(t, "Any food allergies I should know about?").avoidAllergens).toEqual([a]));
  it.each([["300 please", 300], ["500ish", 500]] as const)("'%s' answering the budget question", (t, n) => expect(limitsFromTurn(t, "What's your budget?").maxTotal).toBe(n));
  it("'actually 250' after a list under ₹300", () => expect(limitsFromTurn("actually 250", "Here are three under ₹300.").maxTotal).toBe(250));
  it("'biryani for 2 under 300 each' → ₹600 for 2", () => expect(limitsFromMessage("biryani for 2 under 300 each")).toMatchObject({ maxTotal: 600, people: 2 }));
  it("'500 for both' → ₹500 for 2", () => expect(limitsFromMessage("500 for both")).toMatchObject({ maxTotal: 500, people: 2 }));
  it.each(["veg thali", "1 veg thali and 1 chicken biryani"])("'%s' sets no chat diet", (t) => expect(limitsFromMessage(t).diet).toBeUndefined());
});

describe("yes forms, headcount, quantities", () => {
  it.each(["fine", "that's fine", "alright", "sure thing", "kk", "okk", "okie", "okayy", "yaa", "👍"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));
  it("'fine but make it two' is not", () => expect(isAffirmative("fine but make it two")).toBe(false));
  it.each(["dosa for 2", "idli for 2", "noodles for 2"])("%s → 2", (t) => expect(headcount(t)).toBe(2));
  it.each([["masala dosa 2 plates", 2], ["masala dosa qty 3", 3], ["masala dosa (2)", 2]] as const)("%s → %i", (t, n) => expect(statedQuantity(t, "Masala Dosa")).toBe(n));
});
