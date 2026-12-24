import { describe, expect, it } from "vitest";
import { mergeAllergenEdit } from "@/lib/safety";

describe("saving allergies from a profile page", () => {
  it("keeps an allergy saved from another tab since this page opened", () => {
    // This page opened with [peanut]; another tab then added dairy; this page adds soy.
    const r = mergeAllergenEdit(["peanut", "dairy"], ["peanut", "soy"], ["peanut"]);
    expect([...r.next].sort()).toEqual(["dairy", "peanut", "soy"]);
    expect(r.removed).toEqual([]);
  });
  it("a removal is reported so it can be confirmed", () => {
    expect(mergeAllergenEdit(["peanut", "dairy"], ["peanut"], ["peanut", "dairy"])).toEqual({ next: ["peanut"], removed: ["dairy"] });
  });
  it("removing something already gone elsewhere asks nothing", () => {
    expect(mergeAllergenEdit(["peanut"], ["peanut"], ["peanut", "dairy"])).toEqual({ next: ["peanut"], removed: [] });
  });
  it("without a starting list (an API call), the sent list is compared with what is stored", () => {
    expect(mergeAllergenEdit(["peanut", "dairy"], ["peanut"]).removed).toEqual(["dairy"]);
    expect([...mergeAllergenEdit(["peanut"], ["peanut", "egg"]).next].sort()).toEqual(["egg", "peanut"]);
  });
});
