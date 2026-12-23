import { describe, expect, it } from "vitest";
import { numbersIn, unseenFacts } from "@/agent/grounding";

const DISHES = ["Kadai Paneer (Regular)", "Veg Fried Rice (Large)", "Masala Dosa", "Paneer Tikka", "Paneer Tikka Masala (Combo)"];
const toolText = JSON.stringify({ restaurants: [{ top_dishes: [{ name: "Kadai Paneer (Regular)", price: 272, eta_minutes: 31 }, { name: "Masala Dosa", price: 120, eta_minutes: 24 }] }], total: 272 });
const seen = (extra = "") => ({ text: toolText, numbers: [...numbersIn(toolText), ...numbersIn(extra)], knownDishes: DISHES });

describe("is the reply backed by what the tools returned?", () => {
  it("passes a reply that quotes only what was returned", () => {
    expect(unseenFacts("Kadai Paneer is ₹272 and arrives in about 31 minutes; a Masala Dosa is ₹120, about 25 min.", seen())).toEqual([]);
  });

  it("flags a price, a time and a dish no tool gave (the 'Veg Fried Rice ₹180, 30 min' bug)", () => {
    expect(unseenFacts("You could try Veg Fried Rice for ₹180, about 55 minutes.", seen())).toEqual([
      { kind: "unseen_price", said: 180 },
      { kind: "unseen_eta", said: 55 },
      { kind: "unseen_dish", name: "Veg Fried Rice" },
    ]);
  });

  it("accepts a multiple of a returned price (two portions) and skips amounts used to compare", () => {
    expect(unseenFacts("Two Kadai Paneer come to ₹544.", seen())).toEqual([]);
    expect(unseenFacts("That's ₹34 over your ₹300 limit, and ₹2,000 is where you'd confirm twice.", seen("300"))).toEqual([]);
    expect(unseenFacts("I can find something within 30 minutes.", seen("30"))).toEqual([]);
  });

  it("doesn't flag example dishes in a question, only dishes offered with a price or time (eval false positives)", () => {
    expect(unseenFacts("What are you in the mood for?\n- North Indian (paneer, dal makhani, naan)\n- Veg biryani", seen())).toEqual([]);
    expect(unseenFacts("Veg Fried Rice is ₹272 there.", seen())).toEqual([{ kind: "unseen_dish", name: "Veg Fried Rice" }]);
  });

  it("names a longer dish once, not also its shorter cousin", () => {
    const t = JSON.stringify({ name: "Paneer Tikka Masala (Combo)", price: 300 });
    expect(unseenFacts("The Paneer Tikka Masala is ₹300.", { text: t, numbers: numbersIn(t), knownDishes: DISHES })).toEqual([]);
  });
});

import { silentSubstitutes } from "@/agent/grounding";

describe("a substitute added without saying so", () => {
  const search = (asked_for: string, exact_matches: number) => ({ name: "search_restaurants", ok: true, result: { asked_for, exact_matches } });
  const add = (id: string, name: string) => ({ name: "add_to_cart", ok: true, input: { dish_id: id }, result: { items: [{ dish_id: id, name }] } });

  it("flags 'paneer pakora' → Kadai Paneer when the reply passes it off", () => {
    expect(silentSubstitutes("Added Kadai Paneer to your dabba, ₹272.", [search("paneer pakora", 0), add("D1", "Kadai Paneer")])).toEqual([{ asked: "paneer pakora", added: "Kadai Paneer" }]);
  });

  it("is fine when the reply says it's a substitute, or names what's missing", () => {
    const calls = [search("paneer pakora", 0), add("D1", "Kadai Paneer")];
    expect(silentSubstitutes("There's no paneer pakora here, so I added Kadai Paneer, the closest.", calls)).toEqual([]);
    expect(silentSubstitutes("Pakora isn't on any menu; Kadai Paneer is added instead.", calls)).toEqual([]);
  });

  it("is fine when the dish was found, or the added dish has every word", () => {
    expect(silentSubstitutes("Added.", [search("masala dosa", 15), add("D2", "Masala Dosa (Large)")])).toEqual([]);
    expect(silentSubstitutes("Added.", [search("egg fried rice", 0), add("D3", "Egg Fried Rice")])).toEqual([]);
    expect(silentSubstitutes("Added.", [add("D4", "Kadai Paneer")])).toEqual([]);
  });

  it("only for a dish the person asked for: 'you pick' means the search words were Genie's (FAILURES #22)", () => {
    const calls = [search("noodles rice", 0), add("D9", "Lemon Rice (Regular)")];
    expect(silentSubstitutes("I picked Lemon Rice, ₹272.", calls, "you pick whatever fits best, go ahead")).toEqual([]);
    expect(silentSubstitutes("Added Lemon Rice, ₹272.", calls, "veg noodles please")).toEqual([{ asked: "noodles rice", added: "Lemon Rice (Regular)" }]);
  });

  it("uses the latest search: a later exact search clears an earlier miss", () => {
    expect(silentSubstitutes("Added.", [search("veg momos", 0), search("veg manchurian", 4), add("D5", "Veg Manchurian")])).toEqual([]);
  });
});

describe("a total of dishes named together (FAILURES #24)", () => {
  const seenJson = JSON.stringify({ restaurants: [{ top_dishes: [{ dish_id: "D1", name: "Butter Chicken (Special)", price: 409 }, { dish_id: "D2", name: "Jeera Rice", price: 210 }, { dish_id: "D3", name: "Jeera Rice (Special)", price: 52 }] }] });
  const facts = { text: JSON.stringify([{ type: "text", text: seenJson }]), numbers: [409, 210, 52], knownDishes: ["Butter Chicken (Special)", "Jeera Rice", "Jeera Rice (Special)"] };
  it("accepts the sum of the dishes in the sentence, even from escaped JSON", () => {
    expect(unseenFacts("1. **Butter Chicken (Special) + Jeera Rice** from Dragon Express 9: ₹619 total, about 41 min", facts).filter((u) => u.kind === "unseen_price")).toEqual([]);
  });
  it("still flags a total that isn't their sum", () => {
    expect(unseenFacts("Butter Chicken (Special) + Jeera Rice comes to ₹900.", facts).filter((u) => u.kind === "unseen_price")).toEqual([{ kind: "unseen_price", said: 900 }]);
  });
});

describe("an amount the person is invited to type is not a price (FAILURES #25)", () => {
  it("skips 'reply \"₹350\"', still flags a price nobody returned", () => {
    const f = { text: JSON.stringify({ name: "Veg Thali (Coastal)", price: 319 }), numbers: [319], knownDishes: ["Veg Thali (Coastal)"] };
    expect(unseenFacts('Or reply **"₹350"** for the Veg Thali (Coastal), which costs ₹319.', f)).toEqual([]);
    expect(unseenFacts("The Veg Thali (Coastal) costs ₹350.", f)).toEqual([{ kind: "unseen_price", said: 350 }]);
  });
});


import { falseUnavailable } from "@/agent/grounding";
describe("a dish called unavailable that is on a menu here and fits", () => {
  const sold = ["Masala Dosa (Large)", "Masala Dosa", "Idli Sambar"];
  it("flags 'no one sells Masala Dosa here' when it's sold and fits", () => {
    expect(falseUnavailable("Sorry, no restaurant in Bengaluru sells Masala Dosa.", sold)).toEqual(["Masala Dosa"]);
    expect(falseUnavailable("I couldn't find Idli Sambar anywhere.", sold)).toEqual(["Idli Sambar"]);
  });
  it("is fine about dishes not sold here, and about sentences on limits, times or closed kitchens", () => {
    expect(falseUnavailable("No restaurant here sells Veg Momos.", sold)).toEqual([]);
    expect(falseUnavailable("I couldn't find Masala Dosa under ₹100.", sold)).toEqual([]);
    expect(falseUnavailable("Masala Dosa isn't available right now: the kitchen is closed.", sold)).toEqual([]);
    expect(falseUnavailable("Masala Dosa is ₹272 and arrives in 30 minutes.", sold)).toEqual([]);
  });
});
