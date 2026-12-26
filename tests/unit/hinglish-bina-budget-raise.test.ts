import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcountChange, limitsFromMessage, limitsFromTurn } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("Hindi 'X ke bina Y': Y without X", () => {
  it.each([["anda ke bina biryani", "egg", "biryani"], ["mungfali ke bina poha", "peanut", "poha"], ["doodh ke bina chai", "dairy", "chai"], ["kaju ke bina korma", "tree_nut", "korma"], ["bina anda ke biryani", "egg", "biryani"]] as const)("%s → avoid %s, look for %s", (t, code, dish) => {
    expect(limitsFromMessage(t).avoidAllergens).toEqual([code]);
    expect(interpretQuery(t, {}).tokens).toContain(dish);
  });
  it("'pyaaz lehsun ke bina paneer' leaves onion and garlic out and keeps paneer", () => {
    expect(limitsFromMessage("pyaaz lehsun ke bina paneer").avoidAllergens ?? []).toEqual([]);
    expect(interpretQuery("pyaaz lehsun ke bina paneer", {}).tokens).toContain("paneer");
  });
  it("'anda, kaju ya soya nahi chahiye' keeps all three", () => expect([...(limitsFromMessage("anda, kaju ya soya nahi chahiye").avoidAllergens ?? [])].sort()).toEqual(["egg", "soy", "tree_nut"]));
});

describe("a count of people with a diet is their plates", () => {
  it.each(["lunch for 8 people, 3 of them are vegetarian, around 2500 in total", "6 people, 2 are vegetarian", "we are 5, 3 vegetarians", "2 of them are veg"])("%s", (t) => {
    expect(limitsFromMessage(t).diet).toBeUndefined();
    expect(interpretQuery(t, {}).filters.group_diets).toEqual(["veg"]);
  });
  it("'I'm vegetarian' is still the order's diet", () => expect(limitsFromMessage("I'm vegetarian").diet).toBe("veg"));
  it("'one of the vegetarians dropped out' → one fewer", () => expect(headcountChange("one of the vegetarians dropped out")).toBe(-1));
});

describe("spice questions without a question mark, and numeric levels", () => {
  it.each(["is it spicy", "is the biryani spicy", "how spicy", "is it hot", "is it mild", "does it have chilli"])("%s sets nothing", (t) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice ?? 1).toBe(1);
    expect(l.maxSpice).toBeUndefined();
  });
  it("a request after the question still counts", () => expect(limitsFromMessage("is it spicy? make it mild").maxSpice).toBe(2));
  it.each([["spice level max 2", undefined, 2], ["spice 3 or less", undefined, 3], ["at least 4 spice", 4, undefined], ["spice level 2", 2, 2]] as const)("%s", (t, min, max) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice).toBe(min);
    expect(l.maxSpice).toBe(max);
  });
});

describe("asking whether something is there is not an allergy", () => {
  it.each(["no curd?", "no paneer?", "is there no paneer?", "paneer nahi hai kya?", "dahi nahi hai kya"])("%s", (t) => expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]));
  it.each([["no peanuts?", "peanut"], ["no paneer", "dairy"]] as const)("%s still avoids %s", (t, code) => expect(limitsFromMessage(t).avoidAllergens).toEqual([code]));
});

describe("raising the budget without the word 'budget'", () => {
  const offer = "Nothing fits under ₹200. Want me to raise the budget to ₹300?";
  it.each(["increase it to 300", "raise it to 300", "make it 300", "ok 300", "300 is fine", "300 chalega", "let's do 300"])("%s after an offer → ₹300", (t) => {
    expect(applyMessageLimits({ maxTotal: 200 }, limitsFromTurn(t, offer)).limits.maxTotal).toBe(300);
  });
  it.each(["make it 3", "yes"])("%s keeps ₹200", (t) => expect(applyMessageLimits({ maxTotal: 200 }, limitsFromTurn(t, offer)).limits.maxTotal).toBe(200));
  it("'make it 300' with no budget talk sets nothing", () => expect(limitsFromTurn("make it 300", "Here you go.").maxTotal).toBeUndefined());
  it("'increase it to 300' counts any time", () => expect(limitsFromTurn("increase it to 300", "Here you go.").maxTotal).toBe(300));
});
