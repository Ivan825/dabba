import { describe, expect, it } from "vitest";
import { limitsFromMessage, statedQuantity } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { normaliseAllergens } from "@/lib/safety";

/** Phrasings found in competitor test lists and scans, checked both ways: what must be kept, and what must add nothing. */
describe("allergens named inside foods, and list shapes", () => {
  it.each([
    ["I'm allergic to peanut butter", ["peanut"]], ["I have a peanut butter allergy", ["peanut"]], ["peanut butter and soy sauce allergy", ["peanut", "soy"]],
    ["soya-sauce allergy", ["soy"]], ["peanutbutter allergy", ["peanut"]], ["soy milk allergy", ["soy"]], ["almond milk allergy", ["tree_nut"]],
    ["allergic to peanuts and to dairy", ["dairy", "peanut"]], ["allergic to peanuts and also to dairy", ["dairy", "peanut"]], ["Peanut and dairy free", ["dairy", "peanut"]],
    ["peanut/dairy free", ["dairy", "peanut"]], ["I have a peanut and a dairy allergy", ["dairy", "peanut"]], ["Don't add any peanuts or any dairy", ["dairy", "peanut"]],
    ["allergic to peanuts. Also dairy.", ["dairy", "peanut"]], ["my son is allergic to eggs and my wife to dairy", ["dairy", "egg"]], ["allergic to peanuts as well as dairy", ["dairy", "peanut"]],
    ["my allergies include peanuts and dairy", ["dairy", "peanut"]], ["it doesn't contain peanuts or dairy", ["dairy", "peanut"]], ["No peanuts due to allergy", ["peanut"]],
    ["no peanuts ever", ["peanut"]], ["No traces of peanuts", ["peanut"]], ["No peanut oil", ["peanut"]], ["It must not contain peanuts", ["peanut"]],
    ["non-dairy please", ["dairy"]], ["I'm severely allergic to even traces of peanuts", ["peanut"]], ["paneer, I am allergic to peanuts and to dairy", ["dairy", "peanut"]],
    ["I'm allergic to peanuts, not dairy", ["peanut"]],
  ] as const)("%s → %j", (t, want) => {
    expect([...(limitsFromMessage(t).avoidAllergens ?? [])].sort()).toEqual([...want].sort());
  });
  it("profile entries with a food phrase", () => {
    expect(normaliseAllergens(["peanut butter", "soy sauce", "almond milk"]).sort()).toEqual(["peanut", "soy", "tree_nut"]);
  });
});

describe("things that must add no allergy", () => {
  it.each(["What is a peanut allergy?", "Do I have a peanut allergy on my profile?", "How do you handle nut allergies?", "Am I allergic to nuts?", "I'm allergic to neither peanuts nor dairy", "None of us is allergic to peanuts", "I have no allergies, add peanuts", "No onions, add eggs", "no chicken, only eggs", "don't add onions or garlic", "I don't eat meat or eggs"])("%s", (t) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
  });
});

describe("spice dislikes and meat variants", () => {
  it.each(["I hate spicy food", "not a fan of spicy food", "don't like it hot", "I avoid spicy food", "teekha pasand nahi", "biryani, I hate spicy food"])("%s → mild", (t) => {
    expect(limitsFromMessage(t).maxSpice).toBe(2);
    expect(limitsFromMessage(t).minSpice).toBeUndefined();
  });
  it("'don't mind spicy' sets nothing", () => {
    const l = limitsFromMessage("don't mind spicy");
    expect(l.minSpice ?? l.maxSpice).toBeUndefined();
  });
  it.each([
    ["I don't eat meat or eggs", "veg"], ["no meat but I eat eggs", "eggetarian"], ["eggs are fine, no meat", "eggetarian"], ["No meat, eggs ok", "eggetarian"],
    ["no meat, get me egg fried rice", "eggetarian"], ["I'm not a meat eater", "veg"], ["something without meat", "veg"], ["meat-free please", "veg"], ["shakahari khana", "veg"],
  ] as const)("%s → %s", (t, diet) => {
    expect(limitsFromMessage(t).diet).toBe(diet);
  });
  it("'no meat but I eat fish' sets no diet (Genie asks)", () => {
    expect(limitsFromMessage("fish curry, no meat but I eat fish").diet).toBeUndefined();
  });
});

describe("ratings, times in words, and quantities after the dish", () => {
  it("ratings", () => {
    for (const [t, r] of [["biryani rating above 4.5", 4.5], ["4+ rated dosa", 4], ["rated 4 and up", 4], ["4 stars or more", 4]] as const) expect(interpretQuery(t, {}).filters.min_rating, t).toBe(r);
  });
  it("times and caps in words", () => {
    expect(interpretQuery("in forty five minutes", {}).filters.max_eta_minutes).toBe(45);
    expect(interpretQuery("within a quarter hour", {}).filters.max_eta_minutes).toBe(15);
    expect(interpretQuery("half an hour", {}).filters.max_eta_minutes).toBe(30);
    expect(limitsFromMessage("no higher than 300").maxTotal).toBe(300);
  });
  it.each(["a couple of masala dosa", "a pair of masala dosas", "masala dosa x2", "masala dosa, 2 plates", "2x masala dosa"])("%s → 2", (t) => {
    expect(statedQuantity(t, "Masala Dosa")).toBe(2);
  });
});
