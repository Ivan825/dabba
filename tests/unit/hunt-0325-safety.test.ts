import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

describe("structured allergen values from outside assistants", () => {
  it.each([[["Peanuts (severe)"], ["peanut"]], [["Dairy Products"], ["dairy"]], [["milk products"], ["dairy"]], [["sea food"], ["fish", "shellfish"]], [["wheat/gluten"], ["gluten"]], [["hazelnuts"], ["tree_nut"]], [["semolina"], ["gluten"]], [["peanut & tree nut"], ["peanut", "tree_nut"]], [["nuts: all kinds"], ["peanut", "tree_nut"]]] as const)("%j → %j", (input, want) => expect(normaliseAllergens([...input])).toEqual([...want]));
  it.each(["nil", "none", "n/a"])("%s is no allergy", (w) => expect(normaliseAllergens([w])).toEqual([]));
});

describe("allergies added later, chained, or without separators", () => {
  it.each(["also dairy", "dairy too", "and dairy", "dairy also", "dairy bhi", "aur dairy bhi", "doodh bhi nahi", "oh and gluten", "forgot to mention, shellfish"])("%s", (t) => expect(so(t).length).toBe(1));
  it.each([
    ["no nuts no dairy no eggs", ["dairy", "egg", "peanut", "tree_nut"]], ["no soy no gluten no eggs no dairy", ["dairy", "egg", "gluten", "soy"]], ["allergic to peanuts dairy", ["dairy", "peanut"]], ["peanut dairy allergy", ["dairy", "peanut"]],
    ["peanuts dairy eggs allergy", ["dairy", "egg", "peanut"]], ["no peanut dairy", ["dairy", "peanut"]], ["peanut allergy. dairy too.", ["dairy", "peanut"]], ["peanut allergy. Also dairy.", ["dairy", "peanut"]],
    ["avoid anything with peanuts in it", ["peanut"]], ["i cant have peanuts its an allergy", ["peanut"]], ["allergic 2 peanuts", ["peanut"]], ["no peanuts (allergy)", ["peanut"]],
    ["I'm allergic to eggs, my wife to dairy", ["dairy", "egg"]], ["my son: peanuts. my daughter: dairy.", ["dairy", "peanut"]], ["is there egg in idli? allergic", ["egg"]], ["kya isme moongphali hai? allergy hai", ["peanut"]], ["rasmalai, hazelnut allergy", ["tree_nut"]], ["no hazelnuts", ["tree_nut"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each(["peanut butter cookie", "egg biryani", "butter chicken", "fish curry", "milk shake please", "paneer, no dairy at all"])("%s adds no extra allergen", (t) => expect(so(t).filter((a) => a !== "dairy" || t.startsWith("paneer"))).toEqual(t.startsWith("paneer") ? ["dairy"] : []));
});

describe("answers to the allergy question", () => {
  it.each([["- peanuts\n- dairy", ["dairy", "peanut"]], ["peanuts\ndairy\neggs", ["dairy", "egg", "peanut"]], ["1. peanuts\n2. dairy", ["dairy", "peanut"]], ["nope, just peanuts", ["peanut"]], ["yes peanuts, severe", ["peanut"]], ["peanuts lol", ["peanut"]], ["Nuts. All kinds.", ["peanut", "tree_nut"]], ["husband: shellfish", ["shellfish"]], ["jee, gluten", ["gluten"]], ["eggs, though cake is fine", ["egg"]], ["hazelnuts", ["tree_nut"]]] as const)("%j → %j", (t, want) => {
    expect([...(limitsFromTurn(t, "Any allergies?").avoidAllergens ?? [])].sort()).toEqual([...want]);
  });
  it("'peanuts, and I'm vegetarian' keeps both", () => expect(limitsFromTurn("peanuts, and I'm vegetarian", "Any allergies?")).toMatchObject({ avoidAllergens: ["peanut"], diet: "veg" }));
  it("'eggs as well' answering the allergy question is egg", () => expect(limitsFromTurn("eggs as well", "Any allergies?").avoidAllergens).toEqual(["egg"]));
  it("'Are there any ingredients you'd like me to avoid?' is an allergy question", () => expect(limitsFromTurn("peanuts", "Are there any ingredients you'd like me to avoid?").avoidAllergens).toEqual(["peanut"]));
  it.each(["500, no nuts", "500, peanuts", "500 and no dairy"])("'%s' answering allergies and budget sets ₹500", (t) => expect(limitsFromTurn(t, "Any allergies, and what's your budget?").maxTotal).toBe(500));
});
