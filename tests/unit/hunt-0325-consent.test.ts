import { describe, expect, it } from "vitest";
import { headcount, isAffirmative, referencedOption, relativeQuantity, unfitOffers } from "@/agent/gates";
import { limitsFromMessage } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
const names = ["Masala Dosa", "Idli Sambar", "Medu Vada"];

describe("yes, picks, people and quantities", () => {
  it.each(["chalo theek hai", "✅", "okey", "go on", "ship it", "👌"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["no", "not yet", "ok but change it", "yes, ₹245 is fine"])("%s is not a plain yes", (t) => expect(isAffirmative(t)).toBe(false));
  it.each([["first and third", ["Masala Dosa", "Medu Vada"]], ["the first two", ["Masala Dosa", "Idli Sambar"]], ["options 1 and 3", ["Masala Dosa", "Medu Vada"]], ["the second one", ["Idli Sambar"]]] as const)("%s → %j", (t, want) => expect(referencedOption(t, reply, names)?.names).toEqual([...want]));
  it.each([["I and my 2 roommates", 3], ["me + 3 friends", 4], ["me and 3 friends", 4]] as const)("%s → %d people", (t, n) => expect(headcount(t)).toBe(n));
  it.each([["do I need one more?", 1, undefined], ["2 more", 1, 3], ["add 2 more", 2, 4], ["one more", 1, 2]] as const)("%s with %d → %s", (t, c, want) => expect(relativeQuantity(t, c)).toBe(want));
  it("'moongfali ka tel aur doodh mat daalna' keeps both", () => expect([...(limitsFromMessage("moongfali ka tel aur doodh mat daalna").avoidAllergens ?? [])].sort()).toEqual(["dairy", "peanut"]));
});

describe("a reply offering a dish that fits nothing", () => {
  const dishes = [{ name: "Butter Chicken", vegType: "nonveg" as const, jainFriendly: false, allergens: ["dairy"] }];
  it("'not too spicy' doesn't hide the offer", () => expect(unfitOffers("I'd suggest Butter Chicken, it's not too spicy.", dishes, { diet: "veg", allergens: [] })).toEqual(["Butter Chicken"]));
  it("'it isn't vegetarian' explains, so no flag", () => expect(unfitOffers("Butter Chicken isn't vegetarian, so I left it out.", dishes, { diet: "veg", allergens: [] })).toEqual([]));
});
