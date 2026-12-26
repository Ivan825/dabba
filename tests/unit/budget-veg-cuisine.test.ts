import { describe, expect, it } from "vitest";
import { applyMessageLimits, limitsFromMessage } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("budget wording", () => {
  it.each(["don't forget my budget of 400", "please don't remove the limit", "don't ignore the budget", "never forget the limit"])("%s keeps the limit", (t) => expect(limitsFromMessage(t).liftTotal).toBeFalsy());
  it.each([["drop the budget to 300", 300], ["reduce budget to 250", 250], ["set budget to 300", 300], ["change budget to 300", 300], ["cut the limit to 300", 300]] as const)("%s → ₹%i", (t, n) => {
    expect(limitsFromMessage(t).maxTotal).toBe(n);
    expect(applyMessageLimits({ maxTotal: 600 }, limitsFromMessage(t)).limits.maxTotal).toBe(n);
  });
  it.each(["money is no object", "don't worry about the budget", "I don't care about the price", "unlimited budget", "something medium spicy instead, any price", "remove the limit"])("%s lifts it", (t) => expect(limitsFromMessage(t).liftTotal).toBe(true));
});

describe("'veg' before a dish names the dish, not the person's diet", () => {
  it.each(["veg dum biryani", "veg hakka noodles", "1 veg hakka noodles, 1 chilli chicken", "veg cutlet", "veg dum biryani and a chicken biryani for my brother"])("%s sets no diet", (t) => expect(limitsFromMessage(t).diet).toBeUndefined());
  it.each(["I'm veg", "veg food under 300", "pure veg please", "veg only", "something veg", "veg"])("%s is the diet", (t) => expect(limitsFromMessage(t).diet).toBe("veg"));
  it.each(["non veg is fine", "I eat meat", "everyone eats chicken now"])("'%s' lifts a chat veg diet, never Jain", (t) => {
    expect(applyMessageLimits({ diet: "veg" }, limitsFromMessage(t)).limits.diet).toBeUndefined();
    expect(applyMessageLimits({ diet: "jain" }, limitsFromMessage(t)).limits.diet).toBe("jain");
  });
});

describe("ordinary words are never allergen typos", () => {
  it.each(["no chinese", "chinese nahi", "dinner for 2, no chinese", "spicy but not chinese", "a soda", "pasta please"])("%s", (t) => expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]));
  it("'no cheese' is still dairy", () => expect(limitsFromMessage("no cheese").avoidAllergens).toEqual(["dairy"]));
});

describe("a refused cuisine or dish is left out, never searched for", () => {
  it.each([["anything but south indian", "south"], ["not in the mood for north indian", "north"], ["biryani nahi chahiye, kuch aur", "biryani"], ["no chinese", "chinese"]] as const)("%s", (t, w) => {
    const q = interpretQuery(t, {});
    expect(q.filters.cuisine).toBeUndefined();
    expect(q.exclude).toContain(w);
  });
});
