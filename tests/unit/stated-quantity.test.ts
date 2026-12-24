import { describe, expect, it } from "vitest";
import { readDozens } from "@/lib/hindi";
import { statedQuantity } from "@/agent/gates";

describe("the quantity the person said for a dish", () => {
  it("reads digits, English and Hindi number words right before the dish name", () => {
    expect(statedQuantity("10 paneer biryanis please", "Paneer Biryani (Large)")).toBe(10);
    expect(statedQuantity("get me two masala dosas", "Masala Dosa")).toBe(2);
    expect(statedQuantity("ek large paneer tikka", "Paneer Tikka (Regular)")).toBe(1);
    expect(statedQuantity("teen plates of chole bhature", "Chole Bhature")).toBe(3);
    expect(statedQuantity("add 2 more naan", "Butter Naan")).toBe(2);
  });

  it("picks the number that belongs to this dish in a list", () => {
    const m = "3 paneer tikka and 2 butter naan";
    expect(statedQuantity(m, "Paneer Tikka")).toBe(3);
    expect(statedQuantity(m, "Butter Naan")).toBe(2);
    expect(statedQuantity("2 chicken biryani and 1 chicken 65", "Chicken 65")).toBe(1);
  });

  it("gives nothing when no number is attached to the dish, or it's ambiguous", () => {
    expect(statedQuantity("do you have paneer tikka?", "Paneer Tikka")).toBeUndefined();
    expect(statedQuantity("paneer tikka for 4 people", "Paneer Tikka")).toBeUndefined();
    expect(statedQuantity("biryani under 300 in 30 minutes", "Veg Biryani")).toBeUndefined();
    expect(statedQuantity("2 veg biryani and 3 chicken biryani", "Mutton Biryani")).toBeUndefined();
    expect(statedQuantity("4, dal makhani", "Dal Makhani")).toBeUndefined();
    expect(statedQuantity("50 samosas", "Samosa")).toBeUndefined();
  });
});

import { alreadyOnProfile, limitsFromMessage } from "@/agent/gates";

describe("an allergy repeated that the profile already has", () => {
  it("names it when every stated allergy is already there (any wording)", () => {
    expect(alreadyOnProfile(limitsFromMessage("no peanuts please").avoidAllergens ?? [], ["peanut"])).toEqual(["peanut"]);
    expect(alreadyOnProfile(limitsFromMessage("moongphali nahi").avoidAllergens ?? [], ["peanut"])).toEqual(["peanut"]);
  });
  it("says nothing when something new was stated, or nothing at all", () => {
    expect(alreadyOnProfile(limitsFromMessage("no peanuts, no soy").avoidAllergens ?? [], ["peanut"])).toEqual([]);
    expect(alreadyOnProfile([], ["peanut"])).toEqual([]);
  });
});

import { doubledQuantity } from "@/agent/gates";
import { normaliseIndic } from "@/lib/hindi";

describe("'double it' doubles the line in the cart", () => {
  it("reads clear doubling phrases, in English and Hinglish", () => {
    for (const m of ["double it", "can you double that?", "make it double", "twice as many please", "do guna kar do", "dugna kar do", "दो गुना कर दो"]) {
      expect(doubledQuantity(normaliseIndic(m), 2), m).toBe(4);
    }
  });
  it("never a bare 'double', and never above 20", () => {
    expect(doubledQuantity("double check the allergens", 2)).toBeUndefined();
    expect(doubledQuantity("one Double Cheese Pizza", 1)).toBeUndefined();
    expect(doubledQuantity("double it", 15)).toBe(20);
    expect(doubledQuantity("double it", 0)).toBeUndefined();
  });
});

import { restaurantSwap } from "@/agent/gates";

describe("a named restaurant that can't take the order is never silently swapped", () => {
  const search = (named: unknown) => ({ name: "search_restaurants", ok: true, result: { named_restaurant: named } });
  it("holds a dish from another kitchen in the turn search said the named one is unavailable", () => {
    expect(restaurantSwap([search({ asked: "Spice House 7", status: "not_found" })], "R073")).toEqual({ asked: "Spice House 7", status: "not_found" });
    expect(restaurantSwap([search({ asked: "Spice Junction 13", status: "closed", restaurant_id: "R013" })], "R073")?.status).toBe("closed");
  });
  it("lets through the named restaurant itself, an available one, or a turn with no name", () => {
    expect(restaurantSwap([search({ asked: "Dosa Point 32", status: "other_city", restaurant_id: "R032" })], "R032")).toBeUndefined();
    expect(restaurantSwap([search({ asked: "Tadka Cafe 73", status: "ok", restaurant_id: "R073" })], "R073")).toBeUndefined();
    expect(restaurantSwap([{ name: "search_restaurants", ok: true, result: {} }], "R073")).toBeUndefined();
    expect(restaurantSwap([], "R073")).toBeUndefined();
  });
});

import { browseOnly, relativeQuantity } from "@/agent/gates";

describe("'halve it' and 'one less' set the line from what is in the cart", () => {
  it("halves and takes one off, in English and Hinglish", () => {
    for (const m of ["halve it", "make it half", "half of that please", "aadha kar do"]) expect(relativeQuantity(normaliseIndic(m), 4), m).toBe(2);
    expect(relativeQuantity("halve it", 3)).toBe(1);
    for (const m of ["one less", "remove one", "take one off", "ek kam kar do"]) expect(relativeQuantity(normaliseIndic(m), 3), m).toBe(2);
    expect(relativeQuantity("double it", 3)).toBe(6);
  });
  it("leaves a single dish and unrelated words to the model", () => {
    expect(relativeQuantity("one less", 1)).toBeUndefined();
    expect(relativeQuantity("halve it", 1)).toBeUndefined();
    expect(relativeQuantity("half plate biryani", 2)).toBeUndefined();
    expect(relativeQuantity("one less spicy please", 2)).toBeUndefined(); // about spice, not how many
    expect(relativeQuantity("ek kam teekha", 2)).toBeUndefined();
  });
});

describe("a question about a change is not the change", () => {
  it.each(["how much if I double it?", "what if I add a gulab jamun?", "what would the total be if I add one more", "kitna hoga agar do kar du?", "agar do kar du to kitna?"])("%s", (m) => expect(browseOnly(m)).toBe(true));
  it.each(["can you double that?", "double it", "add one more"])("%s still changes the cart", (m) => expect(browseOnly(m)).toBe(false));
});

describe("dozens are counted in code", () => {
  it.each([
    ["ek darjan gulab jamun", 12],
    ["a dozen gulab jamun", 12],
    ["one dozen gulab jamuns please", 12],
    ["dozen gulab jamun", 12],
    ["half a dozen gulab jamuns", 6],
    ["aadha darjan gulab jamun", 6],
    ["do darjan gulab jamun", 24],
    ["2 dozen gulab jamun", 24],
    ["एक दर्जन gulab jamun", 12],
  ])("%s → %i", (text, n) => {
    expect(statedQuantity(text, "Gulab Jamun")).toBe(n);
  });
  it("leaves other numbers alone", () => {
    expect(readDozens("for 4 people")).toBe("for 4 people");
    expect(statedQuantity("dozens of options? show me gulab jamun", "Gulab Jamun")).toBeUndefined();
  });
});
