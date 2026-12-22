import { describe, expect, it } from "vitest";
import { correctWord, editDistance, skeleton } from "@/lib/commerce/catalogue";

describe("Indian spelling skeleton", () => {
  it.each([
    ["biriyani", "biryani"],
    ["daal", "dal"],
    ["jamoon", "jamun"],
    ["bature", "bhature"],
    ["paneer", "panir"],
    ["idly", "idli"],
    ["bhaaji", "bhaji"],
  ])("%s and %s share a skeleton", (a, b) => expect(skeleton(a)).toBe(skeleton(b)));
});

describe("edit distance", () => {
  it("counts swaps as one edit and caps early", () => {
    expect(editDistance("masala", "masla")).toBe(1);
    expect(editDistance("chiken", "chicken")).toBe(1);
    expect(editDistance("tikka", "tikak")).toBe(1);
    expect(editDistance("abcdefgh", "zzzzzzzz", 2)).toBe(3);
  });
});

describe("correcting query words to catalogue words", () => {
  const vocab = new Set(["paneer", "tikka", "biryani", "chicken", "masala", "dosa", "manchurian", "gulab", "jamun", "rice", "dal"]);
  it.each([
    ["panner", "paneer"],
    ["biriyani", "biryani"],
    ["chiken", "chicken"],
    ["manchurain", "manchurian"],
    ["jamoon", "jamun"],
    ["masla", "masala"],
  ])("%s → %s", (typo, want) => expect(correctWord(typo, vocab)).toBe(want));

  it("leaves real words and far-off words alone", () => {
    expect(correctWord("dosa", vocab)).toBe("dosa");
    expect(correctWord("pizza", vocab)).toBeNull();
    expect(correctWord("xyz", vocab)).toBeNull();
  });
});
