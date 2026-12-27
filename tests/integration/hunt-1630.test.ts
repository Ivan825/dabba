import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn, statusClaimMismatch } from "@/agent/gates";
import { interpretQuery } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("status: what is on its way is decided by the phrase's first telling noun", () => {
  it.each([
    "Your order of ₹320 is on its way!",
    "Your Paneer Tikka (₹280) is on its way!",
    "Your order of Paneer Tikka worth ₹280 is on its way",
    "Your ₹280 Paneer Tikka is on its way",
    "Your 2 Masala Dosa are on their way!",
    "Your Butter Chicken and 2 naan (₹420) are on its way.",
    "Rider is on the way back to your place with your order.",
    "Your money is safe and the order is on its way.",
  ])("%j claims OUT_FOR_DELIVERY", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("OUT_FOR_DELIVERY"));
  it.each([
    "Done! Your order has been cancelled. Refund initiated, it's on its way.",
    "Your order is cancelled and the refund is initiated; it's on its way back to you.",
    "Order cancelled ✅ The refund has been processed and is now on its way back to you.",
    "Order cancelled. The refund for your biryani is on its way.",
    "Your order has been cancelled. Refund: ₹320, it's on its way to your original payment method.",
    "Cancelled! The money for your order is on its way back to your account.",
    "Your order is cancelled. The amount you paid for the dosa is on its way back.",
    "Order cancelled. Don't worry about the money — it's on its way back.",
    "Done, cancelled. You paid ₹320 — that is on its way back to you.",
    "Your order was cancelled. The cashback is on its way.",
  ])("%j is money going back", (r) => expect(statusClaimMismatch(r, "CANCELLED")).toBeUndefined());
});

describe("a negation covers every word of the run, in English and Hinglish", () => {
  it.each(["teekha ya meetha nahi", "zyada teekha ya oily nahi chahiye", "na spicy na oily", "kuch bhi spicy ya oily nahi, mujhe peanut allergy hai"])("%j is mild, never spicy", (q) => {
    expect(limitsFromMessage(q).minSpice).toBeUndefined();
    expect(limitsFromMessage(q).maxSpice).toBe(2);
    expect(interpretQuery(q, {}).filters.min_spice).toBeUndefined();
  });
  it("the allergy in the same message stays", () => expect(limitsFromMessage("zyada spicy ya oily nahi, peanut se allergy hai").avoidAllergens).toEqual(["peanut"]));
  it.each([["nothing sweet or rich or dairy", ["dairy"]], ["nothing spicy or dairy or eggs please", ["dairy", "egg"]], ["no rich or creamy or dairy", ["dairy"]], ["no peanuts or dairy", ["dairy", "peanut"]]] as const)("%j keeps %j", (q, want) => {
    expect([...(limitsFromMessage(q).avoidAllergens ?? [])].sort()).toEqual([...want]);
    expect([...(limitsFromTurn(q, "Any allergies or foods to avoid?").avoidAllergens ?? [])].sort()).toEqual([...want]);
  });
  it.each(["sweet or spicy, I don't mind", "spicy ya mild, kuch bhi"])("%j sets no taste limit", (q) => {
    const l = limitsFromMessage(q);
    expect(l.minSpice).toBeUndefined();
    expect(l.maxSpice).toBeUndefined();
  });
  it("'paneer, spicy chahiye' still wants spicy", () => expect(limitsFromMessage("paneer, spicy chahiye").minSpice).toBe(4));
});
