import { describe, expect, it } from "vitest";
import { statusClaimMismatch, limitsFromMessage } from "@/agent/gates";
import { interpretQuery, searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress } from "@/lib/geo";

process.env.GENIE_MODEL_READER = "0";

describe("status: each 'on its way' is judged by what is on its way", () => {
  it.each([
    "The paid amount is on its way to your card, and your food is on its way.",
    "Your order is on its way; the extra ₹20 you paid is on its way to your UPI.",
    "Your order is on its way back to you.",
    "Your order is on the way, refund for the missing item is credited.",
    "Haan, aapka order raste mein hai, refund bhi aa jayega.",
    "Your order is on its way, and the ₹40 credit is back to your wallet.",
  ])("%j claims OUT_FOR_DELIVERY", (r) => expect(statusClaimMismatch(r, "PREPARING")).toBe("OUT_FOR_DELIVERY"));
  it.each(["Order cancelled ✅ Your ₹320 is on its way back.", "It's on its way back to your account within 5-7 days.", "Done! Your order is cancelled and ₹450 is on its way back to your account."])("%j is money", (r) => expect(statusClaimMismatch(r, "CANCELLED")).toBeUndefined());
});

describe("price words", () => {
  it.each(["not the most expensive, just good", "not the most expensive biryani", "not the cheapest"])("%j sets no price order", (q) => expect(interpretQuery(q, {}).filters.sort).toBeUndefined());
  it("priciest first puts each kitchen's priciest match first", async () => {
    const u = { diet: "nonveg", allergens: [], address: defaultAddress("Mumbai") } as never;
    const r = (await searchRestaurants(u, { query: "biryani", sort: "price_desc", limit: 5 } as never)) as { restaurants: { top_dishes: { name: string; price: number }[] }[] };
    for (const x of r.restaurants) {
      const biryanis = x.top_dishes.filter((d) => /biryani/i.test(d.name)).map((d) => d.price);
      if (biryanis.length > 1) expect(x.top_dishes[0].price).toBe(Math.max(...biryanis));
    }
  });
});

describe("'not A or B' covers both words", () => {
  it.each(["not expensive or spicy, veg", "nothing spicy or expensive", "not spicy or oily"])("%j is mild in search and in Genie", (q) => {
    expect(interpretQuery(q, {}).filters.min_spice).toBeUndefined();
    expect(interpretQuery(q, {}).filters.max_spice).toBe(2);
    expect(limitsFromMessage(q).minSpice).toBeUndefined();
  });
  it("allergy lists read the same", () => expect([...(limitsFromMessage("no peanuts or dairy").avoidAllergens ?? [])].sort()).toEqual(["dairy", "peanut"]));
});
