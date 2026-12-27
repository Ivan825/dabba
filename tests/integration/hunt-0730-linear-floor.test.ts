import { describe, expect, it } from "vitest";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { allergyAnswer, limitsFromMessage, limitsFromTurn, referencedOption } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

/** No message, however padded, can make a reader slow (the floor walks tokens; input is tidied and capped). */
describe("readers stay fast on adversarial input", () => {
  const inputs = [
    "allergic to peanuts" + " , ".repeat(200) + "biryani", "allergic to peanuts" + " - ".repeat(200) + "biryani", "allergic to peanuts" + " & ".repeat(200) + "x",
    "peanuts" + " , ".repeat(200) + "x allergy", "allergic to peanuts " + "and ".repeat(600) + "eggs", "eggs ".repeat(1000) + "allergy", "allergic to " + "peanuts / ".repeat(300),
    "allergic to " + "peanuts, (x) - & / ; ".repeat(150),
  ];
  it.each(inputs.map((s, i) => [i, s] as const))("input %d reads in under 250 ms", (_i, s) => {
    const t0 = performance.now();
    limitsFromMessage(s);
    interpretQuery(s, {});
    allergyAnswer(s, "Any allergies?");
    expect(performance.now() - t0).toBeLessThan(250);
  });
  it("Devanagari digits survive tidying", () => expect(limitsFromMessage("३०० तक").maxTotal).toBe(300));
});

describe("allergy phrasings that must keep every allergen", () => {
  it.each([
    ["I'm allergic to things like peanuts, get me chicken biryani", ["peanut"]], ["peanuts is my allergy, masala dosa please", ["peanut"]], ["eggs are my allergy", ["egg"]], ["prawns is an allergy for me", ["shellfish"]], ["peanuts = allergy", ["peanut"]],
    ["peanuts wala nahi, allergy hai", ["peanut"]], ["anda wala kuch mat dena, allergy hai", ["egg"]], ["allergic to stuff containing peanuts", ["peanut"]], ["I can't eat peanuts which is annoying, get me pad thai", ["peanut"]],
    ["kaju aur doodh se mujhe allergy hai", ["dairy", "tree_nut"]], ["moongphali se allergy, doodh bhi", ["dairy", "peanut"]], ["i am allergic to cashews, and peanuts mostly", ["peanut", "tree_nut"]], ["severe allergy to peanuts and a mild one to eggs", ["egg", "peanut"]],
    ["allergic to peanuts and slightly to eggs", ["egg", "peanut"]], ["allergic to dairy, eggs, cashews so no biryani", ["dairy", "egg", "tree_nut"]], ["kaju, doodh allergy", ["dairy", "tree_nut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each(["order prawns, peanut allergy", "masala chai with milk, peanut allergy", "add eggs, also peanut allergy", "noodles with soy sauce, peanut allergy", "paneer, peanut allergy"])("'%s' → peanut only (the order isn't an allergy)", (t) => expect(so(t)).toEqual(["peanut"]));
});

describe("answers and picks", () => {
  const turn = (t: string) => [...(limitsFromTurn(t, "Any food allergies I should know about?").avoidAllergens ?? [])].sort();
  it.each([["Eggs. No allergies though", []], ["eggs? no, I eat eggs", []], ["peanuts? no, none", []], ["peanuts so be careful", ["peanut"]], ["peanuts and shellfish so please be careful", ["peanut", "shellfish"]]] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names?.[0];
  it.each([["the second one?", "Idli Sambar"], ["can I have the second one?", "Idli Sambar"], ["option 3?", "Medu Vada"], ["first one chalega?", "Masala Dosa"], ["pehla wala de do?", "Masala Dosa"], ["doosra wala?", "Idli Sambar"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toBe(d));
  it.each(["second one is veg right?", "the first one is spicy?", "the second one but cheaper?"])("'%s' picks nothing", (t) => expect(pick(t)).toBeUndefined());
});
