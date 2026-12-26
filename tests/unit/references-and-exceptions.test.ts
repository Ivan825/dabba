import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcount, isAffirmative, limitsFromMessage, pickedCount, referencedOption, relativeQuantity } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("an egg said with 'without' never relaxes a veg diet", () => {
  it.each(["without egg is ok", "no egg is ok", "without eggs is fine", "anything without egg is ok", "I eat eggs? no", "with egg is ok? no", "egg-free is ok"])("%s keeps veg", (t) => {
    expect(applyMessageLimits({ diet: "veg" }, limitsFromMessage(t)).limits.diet).toBe("veg");
  });
  it.each(["with egg is ok", "I eat eggs", "eggs are fine"])("%s relaxes to eggetarian", (t) => {
    expect(applyMessageLimits({ diet: "veg" }, limitsFromMessage(t)).limits.diet).toBe("eggetarian");
  });
});

describe("an allergy beside a denial or as an exception", () => {
  it.each([
    "nobody is allergic except my son, to peanuts", "no one is allergic except to peanuts", "no allergy to dairy, but peanuts yes", "I'm not allergic to dairy but I am to peanuts",
    "no gluten allergy, only peanuts", "no real allergies, just peanuts", "no allergies. no peanuts though", "dairy is fine, peanuts are not",
  ])("%s → peanut only", (t) => expect(limitsFromMessage(t).avoidAllergens).toEqual(["peanut"]));
  it("'no allergy except a mild one to peanuts' → peanut, and no spice limit", () => {
    const l = limitsFromMessage("no allergy except a mild one to peanuts");
    expect(l.avoidAllergens).toEqual(["peanut"]);
    expect(l.maxSpice).toBeUndefined();
  });
  it.each(["no allergies", "just peanuts please", "peanuts are not my favourite"])("%s adds nothing", (t) => expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]));
});

describe("meat said for the whole group or part of it", () => {
  it.each(["we're 3, nobody eats meat", "none of us eat meat", "nothing non veg", "no chicken no mutton no fish"])("%s → veg for the order", (t) => expect(limitsFromMessage(t).diet).toBe("veg"));
  it.each(["dinner for 4 flatmates, 2 of them don't eat meat, under 1200", "we are 4, 2 don't eat meat", "two are veg, two non-veg"])("%s → a plate rule", (t) => {
    expect(limitsFromMessage(t).diet).toBeUndefined();
    expect(interpretQuery(t, {}).filters.group_diets).toEqual(["veg"]);
  });
});

describe("disliking mild food", () => {
  it.each(["mild is boring", "not a fan of mild food", "i hate mild food", "too bland, more spice"])("%s → at least 3", (t) => {
    expect(limitsFromMessage(t).minSpice).toBe(3);
    expect(limitsFromMessage(t).maxSpice).toBeUndefined();
  });
  it("'mild please' is still mild", () => expect(limitsFromMessage("mild please").maxSpice).toBe(2));
});

describe("exclusions of more than one word", () => {
  it("'paneer but not butter masala' leaves out the phrase, not every masala", () => expect(interpretQuery("paneer but not butter masala", {}).exclude).toEqual(["butter masala"]));
  it("'biryani but not chicken biryani'", () => expect(interpretQuery("biryani but not chicken biryani", {}).exclude).toEqual(["chicken biryani"]));
  it("'not too spicy paneer' is a spice wish, not an exclusion", () => expect(interpretQuery("not too spicy paneer", {}).exclude).toEqual([]));
});

describe("pointing at an option by position", () => {
  const names = ["Paneer Tikka", "Paneer Butter Masala", "Butter Masala", "Kadai Paneer (Regular)", "Veg Dum Biryani"];
  const reply = "Here are three: 1. **Kadai Paneer** (₹220), 2. **Paneer Butter Masala** (₹240), 3. **Paneer Tikka** (₹260). Which one?";
  it.each([
    ["the second one", "Paneer Butter Masala"], ["pehla wala", "Kadai Paneer"], ["last option please", "Paneer Tikka"], ["2nd", "Paneer Butter Masala"],
    ["second one, 2 plates", "Paneer Butter Masala"], ["that's my first time ordering here, the third one", "Paneer Tikka"],
  ] as const)("%s → %s", (t, name) => expect(referencedOption(t, reply, names)?.name).toBe(name));
  it.each(["the first restaurant", "paneer tikka please", "at first I wanted biryani"])("%s points at nothing", (t) => expect(referencedOption(t, reply, names)).toBeUndefined());
  it("a reply with one dish offers no positions", () => expect(referencedOption("the second one", "Try Paneer Tikka.", names)).toBeUndefined());
  it.each(["one more", "add another", "ek aur", "same again"])("%s → one more of the dish", (t) => expect(relativeQuantity(t, 2)).toBe(3));
  it("'one more thing' is not a quantity", () => expect(relativeQuantity("one more thing", 2)).toBeUndefined());
  it.each(["2 of the second", "two of the first"])("%s → 2", (t) => expect(pickedCount(t)).toBe(2));
});

describe("smaller forms", () => {
  it.each(["great, send it", "send it", "fine, order", "order", "yahi bhej do", "yea", "yess"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["order?", "don't order"])("%s is not", (t) => expect(isAffirmative(t)).toBe(false));
  it.each([["me and my wife and 2 kids", 4], ["me and 3 friends", 4], ["4 flatmates", 4], ["3 of us", 3], ["for me and 2 colleagues", 3]] as const)("%s → %i", (t, n) => expect(headcount(t)).toBe(n));
});
