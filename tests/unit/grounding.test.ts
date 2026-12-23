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
