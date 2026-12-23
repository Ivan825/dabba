import { describe, expect, it } from "vitest";
import { dishCardsFrom } from "@/lib/dish-cards";

const search = (restaurants: unknown[], ok = true) => ({ name: "search_restaurants", ok, result: { restaurants } });
const r = (name: string, ...dishes: [string, string, number][]) => ({ name, top_dishes: dishes.map(([dish_id, n, price]) => ({ dish_id, name: n, price, eta_minutes: 30, rating: 4.2, why: "veg, peanut-free, under ₹300" })) });

describe("dish cards from Genie's search", () => {
  it("takes the top dish of up to three restaurants from the last successful search", () => {
    const cards = dishCardsFrom([search([r("A", ["D1", "Kadai Paneer", 272], ["D2", "Dal", 200]), r("B", ["D3", "Masala Dosa", 120]), r("C", ["D4", "Idli", 90]), r("D", ["D5", "Pulao", 210])])]);
    expect(cards.map((c) => c.dishId)).toEqual(["D1", "D3", "D4"]);
    expect(cards[0]).toMatchObject({ name: "Kadai Paneer", restaurant: "A", price: 272, eta: 30, why: "veg, peanut-free, under ₹300" });
  });

  it("when nothing matched, shows the safe dishes instead, else the closest-if-you-relax ones with what they relax", () => {
    const safe = { name: "search_restaurants", ok: true, result: { restaurants: [], safe_instead: [{ dish_id: "D7", name: "Fish Fry", restaurant: "Sea", price: 300, eta_minutes: 35, why: "same cuisine (Seafood), and it fits your rules" }] } };
    expect(dishCardsFrom([safe])).toEqual([{ dishId: "D7", name: "Fish Fry", restaurant: "Sea", price: 300, eta: 35, why: "same cuisine (Seafood), and it fits your rules" }]);
    const relax = { name: "search_restaurants", ok: true, result: { restaurants: [], closest_if_you_relax: [{ dish_id: "D8", name: "Dal", restaurant: "R", price: 334, eta_minutes: 30, relaxes: "₹34 over ₹300" }] } };
    expect(dishCardsFrom([relax])[0].why).toBe("only if you're OK with ₹34 over ₹300");
  });

  it("ignores failed searches and other tools; uses the latest search", () => {
    expect(dishCardsFrom([search([r("A", ["D1", "X", 100])], false), { name: "add_to_cart", ok: true, result: {} }])).toEqual([]);
    expect(dishCardsFrom([search([r("A", ["D1", "Old", 100])]), search([r("B", ["D9", "New", 150])])]).map((c) => c.name)).toEqual(["New"]);
  });
});
