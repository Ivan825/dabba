import { describe, expect, it } from "vitest";
import { limitsFromMessage } from "@/agent/gates";
import { interpretQuery, readReactions } from "@/lib/commerce/catalogue";
import { normaliseIndic } from "@/lib/hindi";

describe("an allergy described as a reaction, with no word 'allergy'", () => {
  it.each([
    ["prawns make my throat swell, one biryani please", ["shellfish"]],
    ["peanuts give me hives", ["peanut"]],
    ["egg makes me sick", ["egg"]],
    ["I get hives from cashews", ["tree_nut"]],
    ["I react badly to dairy", ["dairy"]],
    ["milk doesn't suit me", ["dairy"]],
    ["my doctor told me to avoid peanuts", ["peanut"]],
    ["I'm not allowed to eat egg", ["egg"]],
    ["prawn se khujli hoti hai", ["shellfish"]],
    ["doodh suit nahi karta", ["dairy"]],
  ])("%s → avoids %s, bound like any allergy", (text, want) => {
    expect(limitsFromMessage(normaliseIndic(text)).avoidAllergens).toEqual(want);
  });

  it("a food the data has no allergen for is left out by name and reported", () => {
    const t = "kathal khane se gala band ho jata hai, ek masala dosa bhej do";
    expect(interpretQuery(t, {}).exclude).toContain("kathal");
    expect(readReactions(t).foods).toEqual(["kathal"]);
    expect(interpretQuery("doctor ne baingan mana kiya hai", {}).exclude).toContain("baingan");
    // What they did ask for is still searched.
    expect(interpretQuery(t, {}).tokens).toEqual(expect.arrayContaining(["masala", "dosa"]));
  });

  it("a reaction to spicy food is a ceiling, never a request for spicy", () => {
    expect(limitsFromMessage("spicy food gives me acidity")).toEqual({ maxSpice: 2 });
    expect(limitsFromMessage("teekha khane se acidity hoti hai")).toEqual({ maxSpice: 2 });
    expect(limitsFromMessage("something spicy")).toEqual({ minSpice: 4 });
  });

  it("leaves ordinary messages alone", () => {
    for (const t of ["that makes me happy", "dosa please", "this gives me ideas", "paneer under 300"]) expect(readReactions(t).foods, t).toEqual([]);
  });
});

describe("more ways of ruling a food out", () => {
  it.each([
    ["please don't put peanuts", { avoidAllergens: ["peanut"] }],
    ["I don't want any egg", { avoidAllergens: ["egg"] }],
    ["do not add dairy please", { avoidAllergens: ["dairy"] }],
    ["don't include soy", { avoidAllergens: ["soy"] }],
    ["don't give me paneer", { avoidAllergens: ["dairy"] }],
    ["I hate peanuts", { avoidAllergens: ["peanut"] }],
    ["I don't want spicy food", { maxSpice: 2 }],
    ["don't add it yet", {}],
    ["don't want anything else", {}],
  ] as const)("%s", (t, want) => expect(limitsFromMessage(t)).toEqual(want));

  it("a disliked food that isn't an allergen is left out by name, filler words aren't", () => {
    expect(interpretQuery("I hate mushrooms", {}).exclude).toEqual(["mushrooms"]);
    expect(interpretQuery("don't add it yet", {}).exclude).toEqual([]);
  });
});

describe("the allergy said after the dish", () => {
  it.each([
    ["egg biryani gives me allergies", ["egg"]],
    ["egg biryani, I'm allergic", ["egg"]],
    ["prawns give me an allergy", ["shellfish"]],
    ["paneer tikka, i am allergic to it", ["dairy"]],
    ["peanut chikki se allergy hai", ["peanut"]],
  ] as const)("%s → %s", (t, want) => expect(limitsFromMessage(t).avoidAllergens).toEqual(want));
});
