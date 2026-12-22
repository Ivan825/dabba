import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditDishes } from "../../evals/dataset-audit";

describe("the dataset's labels, checked against dish names", () => {
  const dishes = JSON.parse(readFileSync("data/dishes.json", "utf8"));
  const a = auditDishes(dishes);

  it("finds exactly one labelling gap: Bhel Puri has no gluten label (handled by mayContain)", () => {
    expect(a.impliedNotLabelled.map((x) => `${x.dish}:${x.allergen}:${x.count}`)).toEqual(["Bhel Puri:gluten:64"]);
  });

  it("finds no meat marked veg and no egg marked veg", () => {
    expect(a.meatNotNonveg).toEqual([]);
    expect(a.eggMarkedVeg).toEqual([]);
  });
});
