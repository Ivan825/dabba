import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcount, inventedFacts, isAffirmative, limitsFromMessage } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("a diet after an allergy list is a diet", () => {
  const allergies = [["peanuts", "peanut"], ["dairy", "dairy"], ["eggs", "egg"], ["soy", "soy"]] as const;
  const leads = [(a: string) => `allergic to ${a}`, (a: string) => `no ${a}`, (a: string) => `${a} allergy`];
  const seps = [", ", " and ", " & ", ", and I'm "];
  const diets = [["vegetarian", "veg"], ["veg", "veg"], ["pure veg", "veg"], ["jain", "jain"], ["eggetarian", "eggetarian"]] as const;
  const tails = ["", " please", " only"];
  for (const [w, code] of allergies)
    for (const lead of leads)
      for (const sep of seps)
        for (const [d, diet] of diets)
          for (const tail of tails) {
            const t = `${lead(w)}${sep}${d}${tail}`;
            it(t, () => {
              const l = limitsFromMessage(t);
              expect(l.avoidAllergens).toEqual([code]);
              expect(l.diet).toBe(diet);
            });
          }
  it("'eggs and veg' is still eggetarian", () => expect(limitsFromMessage("eggs and veg").diet).toBe("eggetarian"));
  it("'allergic to eggs and veg biryani' names a dish", () => {
    const l = limitsFromMessage("allergic to eggs and veg biryani");
    expect(l.avoidAllergens).toEqual(["egg"]);
    expect(l.diet).toBeUndefined();
  });
});

describe("spice dislikes and levels", () => {
  it.each(["spicy food doesn't suit me", "im not into spicy", "spicy is not my thing", "spicy isn't for me", "i'm not a spicy person", "mildly spicy"])("%s → at most 2", (t) => {
    expect(limitsFromMessage(t).maxSpice).toBe(2);
    expect(limitsFromMessage(t).minSpice).toBeUndefined();
  });
  it.each(["medium spicy", "a little spicy", "slightly spicy"])("%s → at most 3", (t) => expect(limitsFromMessage(t).maxSpice).toBe(3));
  it("'spicy' is still spicy", () => expect(limitsFromMessage("spicy").minSpice).toBe(4));
});

describe("one member of a group", () => {
  it.each([
    ["order lunch for me and two colleagues, one is jain", ["jain"]], ["one of them is jain", ["jain"]], ["we are 4, one is vegetarian", ["veg"]],
    ["table for 3, one vegan", ["vegan"]], ["we are 4, one vegan, one jain", ["vegan", "jain"]],
  ] as const)("%s: a plate rule, not the chat's", (t, d) => {
    const l = limitsFromMessage(t);
    expect(l.diet).toBeUndefined();
    expect(l.avoidAllergens ?? []).toEqual([]);
    expect(interpretQuery(t, {}).filters.group_diets).toEqual(d);
  });
  it.each([["I'm jain", "jain"], ["one veg biryani", undefined]] as const)("%s", (t, d) => expect(limitsFromMessage(t).diet).toBe(d));
});

describe("denying an allergy adds nothing", () => {
  it.each(["I don't have an allergy to dairy", "no allergy to dairy", "no one has a gluten allergy", "I don't think I'm allergic to dairy", "I don't have an allergy to dairy, paneer tikka", "we have no allergy to peanuts"])("%s", (t) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
  });
  it("a denial and a real allergy in one message", () => expect(limitsFromMessage("I don't have a dairy allergy but I'm allergic to peanuts").avoidAllergens).toEqual(["peanut"]));
  it("'no dairy, allergy' is still an allergy", () => expect(limitsFromMessage("no dairy, allergy").avoidAllergens).toEqual(["dairy"]));
});

describe("smaller forms", () => {
  it.each(["allergic to peanuts and hungry", "allergic to peanuts, help", "allergic to peanuts and starving", "allergic to peanuts asap"])("%s stores only peanut", (t) => expect(limitsFromMessage(t).avoidAllergens).toEqual(["peanut"]));
  it("'bored of paneer' leaves paneer out, without a dairy allergy", () => {
    expect(interpretQuery("bored of paneer", {}).exclude).toContain("paneer");
    expect(limitsFromMessage("bored of paneer").avoidAllergens ?? []).toEqual([]);
  });
  it.each([["8 people", 8], ["10 kids", 10], ["me and my wife", 2], ["biryani for both", 2], ["team of 6", 6], ["2 adults and a toddler", 3], ["2 adults and 3 kids", 5]] as const)("%s → %i", (t, n) => expect(headcount(t)).toBe(n));
  it("'Yeah, place the group order.' is a yes; 'group' alone is not", () => {
    expect(isAffirmative("Yeah, place the group order.")).toBe(true);
    expect(isAffirmative("group")).toBe(false);
  });
  it("'I eat eggs' relaxes a chat veg diet to eggetarian, never Jain, never further", () => {
    expect(applyMessageLimits({ diet: "veg" }, limitsFromMessage("with egg is ok")).limits.diet).toBe("eggetarian");
    expect(applyMessageLimits({ diet: "jain" }, limitsFromMessage("I eat eggs")).limits.diet).toBe("jain");
    expect(applyMessageLimits({ diet: "veg" }, limitsFromMessage("chicken is fine")).limits.diet).toBe("veg");
  });
});

describe("claims about saving, popularity and nutrition", () => {
  it.each([
    ["I've updated your preferences.", "memory"], ["I've saved your peanut allergy.", "memory"], ["I've added peanuts to your allergies.", "memory"],
    ["I'll remember that next time.", "memory"], ["Your diet is now vegetarian.", "memory"], ["It's a bestseller.", "popularity"],
    ["The most popular dish here.", "popularity"], ["It's low in calories.", "popularity"],
  ] as const)("%s → %s", (r, topic) => expect(inventedFacts(r)).toContain(topic));
  it.each(["I've added Paneer Tikka to your cart.", "I can't save your preferences; edit your Profile.", "Your order is placed."])("%s adds nothing", (r) => expect(inventedFacts(r)).toEqual([]));
});
