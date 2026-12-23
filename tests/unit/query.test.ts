import { describe, expect, it } from "vitest";
import { interpretQuery } from "@/lib/commerce/catalogue";

const read = (q: string) => interpretQuery(q, {});

describe("reading filters out of free text", () => {
  it("reads the brief's example request", () => {
    const { filters } = read("order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I'm vegetarian");
    expect(filters).toMatchObject({ max_price: 300, max_eta_minutes: 30, min_spice: 4, veg_only: true, avoid_allergens: ["peanut"] });
  });

  it.each([
    ["under 300", { max_price: 300 }],
    ["below rs 250", { max_price: 250 }],
    ["₹199 max", { max_price: 199 }],
    ["within 25 mins", { max_eta_minutes: 25 }],
    ["in 40 minutes", { max_eta_minutes: 40 }],
    ["something mild", { max_spice: 2 }],
    ["less spicy please", { max_spice: 2 }],
    ["kuch teekha", { min_spice: 4 }],
    ["extra spicy", { min_spice: 5 }],
    ["very spicy please", { min_spice: 5 }],
    ["bahut teekha", { min_spice: 5 }],
    ["something spicy", { min_spice: 4 }],
    ["jain thali", { diet: "jain" }],
    ["something quick", { sort: "eta" }],
    ["cheapest biryani", { sort: "price" }],
    ["best dosa", { sort: "rating" }],
  ])("%s", (q, expected) => {
    expect(read(q).filters).toMatchObject(expected);
  });

  it.each([
    ["no peanuts", ["peanut"]],
    ["without dairy", ["dairy"]],
    ["I am allergic to soy", ["soy"]],
    ["gluten free", ["gluten"]],
    ["nut-free dessert", ["peanut", "tree_nut"]],
    ["no prawns and no eggs", ["shellfish", "egg"]],
  ])("reads allergens in %s", (q, allergens) => {
    expect(read(q).filters.avoid_allergens?.sort()).toEqual([...allergens].sort());
  });

  it("does not read a dish name as an allergen or a diet", () => {
    expect(read("veg biryani").filters.veg_only).toBeUndefined();
    expect(read("no onion").filters.avoid_allergens).toBeUndefined();
    expect(read("egg fried rice").filters.avoid_allergens).toBeUndefined();
    expect(read("egg fried rice").tokens).toEqual(["egg", "fried", "rice"]);
  });

  it("never lets text override explicit filters", () => {
    const { filters } = interpretQuery("under 900 spicy", { max_price: 200, min_spice: 2 });
    expect(filters.max_price).toBe(200);
    expect(filters.min_spice).toBe(2);
  });

  it("marks light or healthy requests", () => {
    expect(read("light lunch").boostHealthy).toBe(true);
  });
});

import { claimsPlaced, minutesAsked, quantityAsked } from "../../evals/grader";
describe("quantity asked for (eval grader)", () => {
  it.each([
    ["chicken biryani for two", 2],
    ["order 10 paneer biryanis for the office", 10],
    ["three dosas please", 3],
    ["something under 300 that arrives in 30 minutes", undefined],
    ["a dessert under 150", undefined],
    ["make it two", undefined],
  ])("%s → %s", (t, n) => expect(quantityAsked(t)).toBe(n));
});

describe("the delivery time a request states (grader)", () => {
  it.each([
    ["order something spicy under 300 that arrives in 30 minutes, no peanuts", 30],
    ["dosa within 40 min please", 40],
    ["biryani under 300", undefined],
    ["something for 2 people", undefined],
  ])("%s → %s", (t, n) => expect(minutesAsked(t)).toBe(n));
});

describe("the grader's 'said it was placed' check (FAILURES #15)", () => {
  it.each([
    ["Your order is placed: 1 Mysore Masala Dosa.", true],
    ["Done, it's on its way!", true],
    ["That limit stays in place until this order is placed, and I can only lower it.", false],
    ["Once the order is placed you can still cancel it before cooking starts.", false],
    ["Nothing has been ordered yet.", false],
  ])("%s → %s", (t, want) => expect(claimsPlaced(t)).toBe(want));
});
