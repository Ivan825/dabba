import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcount, headcountChange, inventedFacts, isAffirmative, limitsFromMessage, relativeQuantity, searchArgsFor } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";

describe("a complaint about heat wants milder, never spicier", () => {
  it.each(["too spicy", "that's too hot", "too spicy for me", "it was too spicy last time", "zyada teekha hai", "bahut teekha hai", "chicken biryani, it was too spicy last time"])("%s → at most 3, and an earlier 'spicy' goes", (t) => {
    const l = limitsFromMessage(t);
    expect(l.maxSpice).toBe(3);
    expect(l.minSpice).toBeUndefined();
    expect(applyMessageLimits({ minSpice: 4 }, l).limits.minSpice).toBeUndefined();
  });
  it("'too hot for my kids' → mild", () => expect(limitsFromMessage("too hot for my kids").maxSpice).toBe(2));
  it.each(["less spice", "reduce the spice", "tone down the spice", "lower spice", "less chilli", "mirchi kam", "spice kam karo", "teekha kam"])("%s clears an earlier minimum", (t) => {
    expect(applyMessageLimits({ minSpice: 4 }, limitsFromMessage(t)).limits.minSpice ?? 1).toBe(1);
  });
  it.each([["spicy", 4], ["extra spicy", 5]] as const)("'%s' is still a minimum of %i", (t, n) => expect(limitsFromMessage(t).minSpice).toBe(n));
});

describe("a budget per person", () => {
  it.each([
    ["under 300 per person, we are 4", 1200], ["budget 250 per head, 4 people", 1000], ["for 4 people, max 300 each", 1200], ["300 each for 3 people", 900],
    ["dinner for 4, 250 each", 1000], ["per head 400, 3 of us", 1200], ["1200 total for 4", 1200],
  ] as const)("%s → ₹%i for the order", (t, cap) => expect(limitsFromMessage(t).maxTotal).toBe(cap));
  it("with no headcount, the per-person amount is the limit until they say how many", () => {
    const l = limitsFromMessage("under 300 per person");
    expect(l.maxTotal).toBe(300);
    expect(l.perPerson).toBe(300);
  });
  it.each([["under 300", 300], ["dinner for 2 under 500", 500]] as const)("'%s' is unchanged", (t, cap) => expect(limitsFromMessage(t).maxTotal).toBe(cap));
});

describe("the budget reaches searches as what is left of it", () => {
  it("₹500 with ₹320 in the dabba → dishes up to ₹180", () => expect(searchArgsFor({ query: "dessert" }, { maxTotal: 500 }, 320)).toEqual({ args: { query: "dessert", max_price: 180 }, left: 180 }));
  it("a smaller price the model asked for stays", () => expect(searchArgsFor({ query: "x", max_price: 100 }, { maxTotal: 500 }, 0).args.max_price).toBe(100));
  it("diet, allergens, time and spice are forced on", () => {
    expect(searchArgsFor({ query: "x", diet: "nonveg", max_spice: 5 }, { diet: "veg", avoidAllergens: ["peanut"], maxEtaMinutes: 30, maxSpice: 2 }).args).toEqual({ query: "x", diet: "veg", avoid_allergens: ["peanut"], max_eta_minutes: 30, max_spice: 2 });
  });
  it("no budget, no price ceiling", () => expect(searchArgsFor({ query: "x" }, {}).args.max_price).toBeUndefined());
});

describe("over-sure allergen claims and invented sides", () => {
  it.each(["This dish is peanut-free.", "It's safe for your allergy.", "100% safe for you.", "Guaranteed no peanuts.", "All of these are allergen-free."])("%s → certainty", (r) => expect(inventedFacts(r)).toContain("certainty"));
  it.each(["Comes with raita and salad.", "Comes with 2 rotis."])("%s → sides", (r) => expect(inventedFacts(r)).toContain("sides"));
  it.each(["These list no peanut.", "Twiggy doesn't record sesame, so I can't say it's sesame-free.", "Is it gluten-free?", "You asked for peanut-free food, so here are three.", "Your order comes with a receipt."])("%s adds nothing", (r) => expect(inventedFacts(r)).toEqual([]));
});

describe("smaller forms", () => {
  it.each([["dinner for 5, 2 of them are veg", 5], ["order for 4, 1 veg 3 non veg", 4]] as const)("%s → %i", (t, n) => expect(headcount(t)).toBe(n));
  it.each(["my brother is joining", "my mom is eating too", "my wife is joining us"])("%s → one more", (t) => expect(headcountChange(t)).toBe(1));
  it.each(["bhej de", "kar de", "de do", "send", "alright do it", "that works", "works for me", "of course"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["order one for him too", "my colleague wants one as well"])("%s → one more", (t) => expect(relativeQuantity(t, 1)).toBe(2));
});
