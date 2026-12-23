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

  it("follows the reply: the dish it names from each restaurant, in the order it names them", () => {
    const tools = [search([r("Chaat Hub 1", ["D1", "Rava Upma", 343], ["D2", "Idli Sambar", 286]), r("Sweet Corner 85", ["D3", "Medu Vada", 341], ["D4", "Idli Sambar", 409])])];
    const reply = "My pick is the Idli Sambar from Sweet Corner 85. Chaat Hub 1 has Rava Upma too.";
    expect(dishCardsFrom(tools, 3, reply).map((c) => `${c.name} @ ${c.restaurant}`)).toEqual(["Idli Sambar @ Sweet Corner 85", "Rava Upma @ Chaat Hub 1"]);
    // A dish named under two restaurants goes with the restaurant it is listed under (live reply, 23 Dec).
    const listed = [search([r("Sweet Corner 85", ["S1", "Idli Sambar", 409], ["S2", "Rava Upma", 272]), r("Chaat Hub 1", ["C1", "Rava Upma", 343], ["C2", "Idli Sambar", 286])])];
    const listReply = "Sweet Corner 85\n- Idli Sambar: ₹409\n- Rava Upma: ₹272\n\nChaat Hub 1\n- Idli Sambar: ₹286\n- Rava Upma: ₹343\n\nThe lightest is the Idli Sambar at Sweet Corner, or the one at Chaat Hub.";
    expect(dishCardsFrom(listed, 3, listReply).map((c) => c.dishId)).toEqual(["S1", "C2"]);
    // "Dish at Restaurant" (Genie's code-only answer): the size named right before the restaurant.
    const atForm = [search([r("Tadka Cafe 73", ["T1", "Kadai Paneer (Regular)", 272]), r("Chaat House 49", ["H1", "Kadai Paneer (Regular)", 277], ["H2", "Kadai Paneer (Combo)", 184])])];
    const atReply = "- **Kadai Paneer (Regular)** at Tadka Cafe 73: ₹272\n- **Kadai Paneer (Combo)** at Chaat House 49: ₹184";
    expect(dishCardsFrom(atForm, 3, atReply).map((c) => c.dishId)).toEqual(["T1", "H2"]);
    // Without a reply, search order and each restaurant's top match.
    expect(dishCardsFrom(tools).map((c) => c.name)).toEqual(["Rava Upma", "Medu Vada"]);
    // A full name with its size wins over another size of the same dish.
    const sized = [search([r("Dosa Point 32", ["D5", "Masala Dosa (Combo)", 343], ["D6", "Masala Dosa (Large)", 272])])];
    expect(dishCardsFrom(sized, 3, "I'd go with the Masala Dosa (Large), ₹272.")[0].dishId).toBe("D6");
  });

  it("ignores failed searches and other tools; uses the latest search", () => {
    expect(dishCardsFrom([search([r("A", ["D1", "X", 100])], false), { name: "add_to_cart", ok: true, result: {} }])).toEqual([]);
    expect(dishCardsFrom([search([r("A", ["D1", "Old", 100])]), search([r("B", ["D9", "New", 150])])]).map((c) => c.name)).toEqual(["New"]);
  });
});
