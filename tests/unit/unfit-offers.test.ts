import { describe, expect, it } from "vitest";
import { unfitOffers } from "@/agent/gates";

const dishes = [
  { name: "Chicken Biryani", vegType: "nonveg" as const, jainFriendly: false, allergens: [] },
  { name: "Chicken Biryani (Large)", vegType: "nonveg" as const, jainFriendly: false, allergens: [] },
  { name: "Veg Dum Biryani", vegType: "veg" as const, jainFriendly: false, allergens: ["dairy"] },
  { name: "Peanut Chikki", vegType: "veg" as const, jainFriendly: true, allergens: ["peanut"] },
  { name: "Masala Dosa", vegType: "veg" as const, jainFriendly: true, allergens: [] },
];

describe("a reply must not offer a dish that fits no version of the person's rules", () => {
  it("offering chicken biryani to a vegetarian is flagged", () => expect(unfitOffers("Would you like the Chicken Biryani? It's popular.", dishes, { diet: "veg", allergens: [] })).toEqual(["Chicken Biryani"]));
  it("offering peanut chikki to someone avoiding peanuts is flagged", () => expect(unfitOffers("Try the Peanut Chikki for dessert.", dishes, { diet: "nonveg", allergens: ["peanut"] })).toEqual(["Peanut Chikki"]));
  it.each(["I can't add the Chicken Biryani, it isn't vegetarian.", "Instead of Chicken Biryani, here's Veg Dum Biryani.", "Chicken Biryani is hidden because of your diet."])("explaining it's ruled out is fine: %s", (r) => expect(unfitOffers(r, dishes, { diet: "veg", allergens: [] })).toEqual([]));
  it("a dish that fits is fine", () => expect(unfitOffers("How about Masala Dosa?", dishes, { diet: "jain", allergens: ["peanut"] })).toEqual([]));
  it("a dish with a fitting version is fine", () => expect(unfitOffers("Veg Dum Biryani is good.", dishes, { diet: "veg", allergens: [] })).toEqual([]));
});
