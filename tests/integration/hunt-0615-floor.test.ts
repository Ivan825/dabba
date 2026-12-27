import { describe, expect, it } from "vitest";
import { allergenFloor } from "@/lib/commerce/catalogue";
import { limitsFromMessage, limitsFromTurn, referencedOption } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();
const turn = (t: string, r: string) => [...(limitsFromTurn(t, r).avoidAllergens ?? [])].sort();

/** The safety floor: when an allergy is plainly stated, no phrasing can lose an allergen. */
describe("allergy statements keep every allergen, whatever the punctuation", () => {
  it.each([
    ["allergic to peanuts (severe), also milk", ["dairy", "peanut"]], ["allergic to peanuts (severe) or milk", ["dairy", "peanut"]], ["allergic to peanuts (severe)/milk", ["dairy", "peanut"]], ["allergic to peanuts (severe). Milk too.", ["dairy", "peanut"]],
    ["allergic to peanuts (severe). Also eggs.", ["egg", "peanut"]], ["allergic to peanuts (severe) and eggs in curry", ["egg", "peanut"]], ["allergic to fish (bad) and soya in biryani", ["fish", "soy"]], ["allergic to peanuts (severe), eggs (mild), and milk", ["dairy", "egg", "peanut"]],
    ["allergic to cashews – mild and fish (very severe), kaju katli", ["fish", "tree_nut"]], ["Allergies - cashews - epipen, lactose [severe]", ["dairy", "tree_nut"]], ["allergic to eggs (severe), also milk. kadai paneer", ["dairy", "egg"]],
    ["milk (mild) allergy", ["dairy"]], ["eggs (mild) allergy", ["egg"]], ["soy (mild)", ["soy"]], ["kaju (mild)", ["tree_nut"]], ["soy (mild), peanuts", ["peanut", "soy"]],
  ] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each([["kadai paneer (mild)", []], ["I'm not allergic to dairy", []], ["I don't have an allergy to dairy", []], ["no one has a gluten allergy", []], ["am I allergic to nuts?, paneer tikka", []], ["my friend used to be allergic to milk but grew out of it", []], ["peanut allergy, get me paneer tikka", ["peanut"]], ["allergic to peanuts and 2 eggs please", ["peanut"]], ["allergic to milk, eggs (mild) and kaju katli", ["dairy", "egg"]]] as const)("%s → %j (nothing invented)", (t, want) => expect(so(t)).toEqual([...want]));
  it("the floor alone ignores dishes after an allergen", () => expect(allergenFloor("allergic to peanuts, egg fried rice and paneer butter masala")).toEqual(["peanut"]));
});

describe("answers to a direct allergy question", () => {
  it.each([["eggs please", ["egg"]], ["milk please", ["dairy"]], ["prawns please", ["shellfish"]], ["yes eggs please", ["egg"]], ["yes (peanuts, eggs)", ["egg", "peanut"]], ["yes (milk, eggs, soy)", ["dairy", "egg", "soy"]], ["two (eggs, tree nuts)", ["egg", "tree_nut"]]] as const)("%j → %j", (t, want) => expect(turn(t, "Any allergies?")).toEqual([...want]));
  it.each(["paneer please", "paneer, butter naan", "egg biryani", "paneer tikka and butter naan please", "no", "none"])("%j → nothing", (t) => expect(turn(t, "Any allergies?")).toEqual([]));
  it.each(["eggs please", "2 eggs"])("%j after 'Got it. Anything else I should know?' is an order", (t) => expect(turn(t, "Got it. Anything else I should know?")).toEqual([]));
  it.each(["not sure", "dunno"])("structured %j is unknown, never none", (v) => expect(normaliseAllergens([v])).toEqual(["unconfirmed_allergies"]));
});

describe("picks", () => {
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  const pick = (t: string) => referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names;
  it.each([["first one is excellent", "Masala Dosa"], ["first one is delicious, add it", "Masala Dosa"], ["the first one is the best", "Masala Dosa"], ["first one is cheaper, take it", "Masala Dosa"], ["second one, but less spicy?", "Idli Sambar"]] as const)("'%s' picks %s", (t, d) => expect(pick(t)).toEqual([d]));
  it.each(["first one, is it veg?", "is the first one spicy?", "what's in the second one?", "first one is pricey", "the second one is fine but cheaper?"])("'%s' picks nothing", (t) => expect(pick(t)).toBeUndefined());
});
