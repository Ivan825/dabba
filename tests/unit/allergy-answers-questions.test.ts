import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";

describe("bare answers to an allergy question", () => {
  it.each([
    ["tree nuts", ["tree_nut"]], ["tree nut", ["tree_nut"]], ["tree nuts too", ["tree_nut"]], ["also tree nuts", ["tree_nut"]], ["peanuts and tree nuts", ["peanut", "tree_nut"]],
    ["sesame seeds", ["sesame"]], ["only dairy, nothing else", ["dairy"]], ["dairy, that's it", ["dairy"]],
  ] as const)("%s → %j", (t, want) => {
    for (const q of ["Any other allergies?", "Which food are you allergic to?"]) expect([...(limitsFromTurn(t, q).avoidAllergens ?? [])].sort(), q).toEqual([...want].sort());
  });
  it.each(["masala dosa", "no"])("'%s' names no allergy", (t) => expect(limitsFromTurn(t, "Any other allergies?").avoidAllergens ?? []).toEqual([]));
});

describe("questions about allergens set none", () => {
  it.each(["what allergens are in it", "what allergens do you avoid", "which allergens do you filter?", "which allergies do you support", "does it contain allergens", "How do you handle nut allergies?", "Do I have a peanut allergy on my profile?", "What is a peanut allergy?", "Am I allergic to nuts?"])("%s", (t) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
  });
  it("a question about one's own allergy still names it", () => expect(limitsFromMessage("does my son's peanut allergy matter?").avoidAllergens).toEqual(["peanut"]));
});

describe("spicy food as a health problem means mild", () => {
  it.each(["allergic to spicy food", "spicy food upsets my stomach", "spicy khana mana hai", "spicy food gives me acidity", "allergic to chilli"])("%s → at most 2", (t) => {
    const l = limitsFromMessage(t);
    expect(l.maxSpice).toBe(2);
    expect(l.minSpice).toBeUndefined();
  });
});

describe("'no allergies except X' and list shapes", () => {
  it.each([["no allergies besides peanuts", "peanut"], ["no allergies except a slight dairy one", "dairy"], ["koi allergy nahi, bas mungfali se", "peanut"], ["no allergies except a mild peanut one", "peanut"]] as const)("%s → %s, no spice rule", (t, code) => {
    const l = limitsFromMessage(t);
    expect(l.avoidAllergens).toEqual([code]);
    expect(l.maxSpice).toBeUndefined();
  });
  it.each([["Allergies:\n- peanuts\n- milk", ["dairy", "peanut"]], ["allergies = peanuts", ["peanut"]], ["allergic to soy (and sesame)", ["sesame", "soy"]]] as const)("%j", (t, want) => {
    expect([...(limitsFromMessage(t).avoidAllergens ?? [])].sort()).toEqual([...want].sort());
  });
});

import { CLEARS_ALLERGY_HOLD } from "@/agent/gates";
describe("what lifts an unnamed-allergy hold (the regex Genie uses)", () => {
  it.each(["no allergies", "none", "koi allergy nahi", "I'm not allergic to anything", "false alarm"])("%s lifts it", (t) => expect(CLEARS_ALLERGY_HOLD.test(t)).toBe(true));
  it.each(["none of these look good", "sorry, no idea which one", "not allergic to peanuts, it's something else", "no wait"])("%s doesn't", (t) => expect(CLEARS_ALLERGY_HOLD.test(t)).toBe(false));
});

describe("more list shapes keep every allergen", () => {
  it.each([
    ["anda nahi, doodh nahi", ["dairy", "egg"]], ["egg nahi, milk nahi", ["dairy", "egg"]], ["मूंगफली नहीं, दूध नहीं", ["dairy", "peanut"]], ["moongfali ka tel aur doodh mat daalna", ["dairy", "peanut"]],
    ["no milk powder", ["dairy"]], ["neither milk nor egg", ["dairy", "egg"]], ["dairy is fine, gluten isn't", ["gluten"]], ["egg-free and soy-free please", ["egg", "soy"]],
    ["I can't eat: peanuts", ["peanut"]], ["Allergic to tree-nuts", ["tree_nut"]], ["egg allergy hai mujhe aur soya se bhi", ["egg", "soy"]],
  ] as const)("%s → %j", (t, want) => expect([...(limitsFromMessage(t).avoidAllergens ?? [])].sort()).toEqual([...want].sort()));
  it("'allergic to neither peanuts nor dairy' is still a denial", () => expect(limitsFromMessage("allergic to neither peanuts nor dairy").avoidAllergens ?? []).toEqual([]));
  it.each([["milk powder", ["dairy"]], ["dudh", ["dairy"]], ["dudh aur anda", ["dairy", "egg"]], ["egg n soy", ["egg", "soy"]], ["egg. soy.", ["egg", "soy"]]] as const)("'%s' as an allergy answer → %j", (t, want) => {
    expect([...(limitsFromTurn(t, "Any food allergies I should know about?").avoidAllergens ?? [])].sort()).toEqual([...want].sort());
  });
});
