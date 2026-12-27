import { describe, expect, it } from "vitest";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { limitsFromMessage, limitsFromTurn, statusClaimMismatch } from "@/agent/gates";

process.env.GENIE_MODEL_READER = "0";
const so = (t: string) => [...(limitsFromTurn(t, "").avoidAllergens ?? [])].sort();
const turn = (t: string) => [...(limitsFromTurn(t, "Any food allergies I should know about?").avoidAllergens ?? [])].sort();

describe("'neither … nor …' is only 'fine' when the fine word follows the list", () => {
  it.each([
    "neither egg nor milk — both are a problem", "neither peanuts nor dairy, it's a problem for my son", "neither peanuts nor dairy please, they are a big problem", "neither peanuts nor dairy, ok?", "neither peanuts nor dairy please, egg is fine",
  ])("%s → both allergens", (t) => expect(so(t).length).toBeGreaterThanOrEqual(2));
  it("'neither peanuts nor dairy, budget 500 is fine' keeps the ₹500 cap", () => expect(limitsFromMessage("neither peanuts nor dairy, budget 500 is fine").maxTotal).toBe(500));
  it("search keeps both and the price", () => expect(interpretQuery("biryani with neither peanuts nor dairy, under 300 is fine", {}).filters).toMatchObject({ max_price: 300, avoid_allergens: expect.arrayContaining(["peanut", "dairy"]) }));
  it.each(["neither peanuts nor dairy bother me", "neither eggs nor milk is an issue", "neither peanuts nor dairy is a problem"])("%s → nothing", (t) => expect(so(t)).toEqual([]));
});

describe("an ellipsis only continues a list when the allergen after it ends the list", () => {
  it.each(["allergic to peanuts... eggs ok", "allergic to peanuts... anda chalega", "allergic to peanuts... paneer please", "allergic to peanuts... milk tea please", "allergic to peanuts... or should I say groundnuts"])("%s → peanut only", (t) => expect(so(t)).toEqual(["peanut"]));
  it.each([["allergic to peanuts... dairy", ["dairy", "peanut"]], ["allergic to peanuts...dairy...eggs", ["dairy", "egg", "peanut"]], ["egg... and peanut allergy", ["egg", "peanut"]]] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
});

describe("closing phrases only remove themselves", () => {
  it.each([
    ["yes that's all, peanuts", ["peanut"]], ["haan that's all, peanuts", ["peanut"]], ["i think that's it, peanuts", ["peanut"]], ["my son only, that's all, peanuts", ["peanut"]],
    ["eggs that's it, and 2 dosas", ["egg"]], ["eggs that's all, also a dosa", ["egg"]], ["fish that's it, and a paneer tikka", ["fish"]], ["eggs that's it, and a biryani please", ["egg"]], ["milk that's it, and a biryani please", ["dairy"]],
    ["peanuts that's it, and a biryani please", ["peanut"]], ["peanuts nothing more, oh and eggs", ["egg", "peanut"]], ["eggs. No allergies though", []],
  ] as const)("%j → %j", (t, want) => expect(turn(t)).toEqual([...want]));
});

describe("status check", () => {
  it.each(["Your order has been delivered, this time on schedule.", "Order delivered! Enjoy."])("%j is checked", (r) => expect(statusClaimMismatch(r, "PLACED")).toBe("DELIVERED"));
  it.each(["Your earlier-placed dinner order has been delivered.", "Your order from the other restaurant has been delivered.", "I can't confirm it has been delivered."])("%j is not a claim about this order", (r) => expect(statusClaimMismatch(r, "PLACED")).toBeUndefined());
});

describe("a one-dish lift in a long message keeps the cap", () => {
  const pad = " We are planning a get together at home with some friends and family and would love a nice spread of food that everyone can enjoy, including a few starters, some mains, and maybe something sweet at the end if there is room for it in the plan.".repeat(4);
  it("'no budget limit for the whole order's dessert' keeps ₹300", () => expect(limitsFromMessage(`Under 300.${pad} Actually no budget limit for the whole order's dessert.`).maxTotal).toBe(300));
  it("'no budget limit for the whole order.' lifts it", () => expect(limitsFromMessage(`Under 300.${pad} Actually no budget limit for the whole order.`).maxTotal).toBeUndefined());
});
