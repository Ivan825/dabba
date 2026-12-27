import { describe, expect, it } from "vitest";
import { interpretQuery, searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress } from "@/lib/geo";

describe("priciest first, and 'nothing expensive' means cheapest first", () => {
  it.each(["most expensive biryani", "costliest paneer dish", "something fancy to splurge on", "sabse mehenga paneer"])("%j → price_desc", (q) => expect(interpretQuery(q, {}).filters.sort).toBe("price_desc"));
  it.each(["nothing expensive, biryani", "not too pricey please", "zyada mehenga nahi", "cheapest biryani"])("%j → price", (q) => {
    const r = interpretQuery(q, {});
    expect(r.filters.sort).toBe("price");
    expect(r.tokens).not.toContain("expensive");
  });
  it("search sorted price_desc puts the priciest matching dish first", async () => {
    const u = { diet: "nonveg", allergens: [], address: defaultAddress("Hyderabad") } as never;
    const r = (await searchRestaurants(u, { query: "biryani", sort: "price_desc", limit: 5 } as never)) as { restaurants: { top_dishes: { price: number }[] }[] };
    const prices = r.restaurants.map((x) => x.top_dishes[0].price);
    expect(prices.length).toBeGreaterThan(1);
    expect([...prices].sort((a, b) => b - a)).toEqual(prices);
  });
});
