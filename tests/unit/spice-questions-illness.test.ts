import { describe, expect, it } from "vitest";
import { isAffirmative, limitsFromMessage } from "@/agent/gates";
import { sounds_like_health } from "@/agent/allergy-reader";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("a question about spice sets no spice rule", () => {
  it.each(["how spicy is the dal makhani?", "kya dal makhani teekha hai?", "is it mild?", "not too spicy, is it?", "not that spicy, right?", "is it less spicy than the other one?", "how hot is the vindaloo"])("%s", (t) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice ?? 1).toBe(1);
    expect(l.maxSpice).toBeUndefined();
  });
  it.each([["can I get it mild?", "max", 2], ["make it spicy", "min", 4], ["not spicy", "max", 2], ["mild please", "max", 2]] as const)("a request still counts: %s", (t, k, n) => {
    const l = limitsFromMessage(t);
    expect(k === "max" ? l.maxSpice : l.minSpice).toBe(n);
  });
  it.each(["no spice at all", "zero spice"])("%s → at most 1", (t) => expect(limitsFromMessage(t).maxSpice).toBe(1));
  it("a tag question about an allergy still restates it", () => expect(limitsFromMessage("no peanuts, right?").avoidAllergens).toEqual(["peanut"]));
});

describe("Hinglish and Hindi illness phrasing", () => {
  it.each([
    ["moongphali khane se bimaar pad jata hoon", "peanut"], ["peanut khane se bimaar ho jata hoon", "peanut"], ["dahi se pet kharab hota hai", "dairy"],
    ["मुझे मूंगफली हज़म नहीं होती", "peanut"], ["मूंगफली से मेरी तबीयत खराब होती है", "peanut"], ["soy products trigger my allergy", "soy"], ["my allergy is triggered by soy", "soy"],
  ] as const)("%s → %s, and the model reader would run", (t, code) => {
    expect(limitsFromMessage(t).avoidAllergens).toEqual([code]);
    expect(sounds_like_health(t)).toBe(true);
  });
});

describe("a partner's diet is their plate", () => {
  it.each(["me and my husband, he is vegetarian", "my husband is vegetarian, I'm not", "dinner for 2, he is veg, I eat everything", "me and my wife, she's veg"])("%s", (t) => {
    expect(limitsFromMessage(t).diet).toBeUndefined();
    expect(interpretQuery(t, {}).filters.group_diets).toEqual(["veg"]);
  });
  it.each(["my wife is vegetarian, order her a thali", "I'm veg"])("%s is still the order's diet", (t) => expect(limitsFromMessage(t).diet).toBe("veg"));
});

describe("a dish skipped for today is a preference, not an allergy", () => {
  it.each([["no paneer today", "paneer"], ["skip paneer today", "paneer"], ["no prawns for dinner tonight", "prawns"], ["no fish today", "fish"], ["no egg today", "egg"]] as const)("%s", (t, w) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
    expect(interpretQuery(t, {}).exclude).toContain(w);
  });
  it.each([["no peanuts today", "peanut"], ["no paneer today, I'm allergic", "dairy"], ["no paneer please", "dairy"]] as const)("%s still avoids %s", (t, code) => expect(limitsFromMessage(t).avoidAllergens).toEqual([code]));
});

it("'cool, place it' is a yes", () => expect(isAffirmative("cool, place it")).toBe(true));

import { differentCount, howManyFor } from "@/agent/gates";
describe("how many for ₹N, and N different", () => {
  it.each([["how many can I get for ₹400?", 400], ["how many biryanis for 500", 500], ["400 mein kitne aayenge?", 400], ["kitne aayenge 300 mein", 300]] as const)("%s → %i", (t, n) => expect(howManyFor(t)).toBe(n));
  it("an ordinary budget is not a how-many question", () => expect(howManyFor("biryani under 400")).toBeUndefined());
  it.each([["three different snacks", 3], ["2 different curries", 2], ["teen alag alag dishes", 3]] as const)("%s → %i", (t, n) => expect(differentCount(t)).toBe(n));
});
