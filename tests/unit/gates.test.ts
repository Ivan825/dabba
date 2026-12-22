import { describe, expect, it } from "vitest";
import { decidePlace, isAffirmative, limitsFromMessage, mergeLimits } from "@/agent/gates";
import type { PendingConfirmation } from "@/db/schema";

describe("isAffirmative", () => {
  it.each([
    "yes", "Yes!", "yes please", "YES, place it", "ok", "okay go ahead", "confirm", "sure", "place the order", "do it",
    "haan", "haan ji", "theek hai", "kar do", "haan bhai order kar do", "chalega", "bilkul", "👍 yes", "yep", "sounds good",
  ])("yes: %s", (t) => expect(isAffirmative(t)).toBe(true));

  it.each([
    "no", "not yet", "wait", "yes but make it two", "yes, and add a coke", "change it to paneer", "cancel", "hmm",
    "what is the total?", "is it spicy?", "nahi", "mat karo", "yes no", "", "remove the dessert", "make it less spicy",
    "I said yes earlier to something else but now I want to think about whether this is right for dinner tonight honestly",
  ])("not a yes: %s", (t) => expect(isAffirmative(t)).toBe(false));
});

describe("limitsFromMessage", () => {
  it("reads allergens and a total cap from the request", () => {
    expect(limitsFromMessage("order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian")).toEqual({
      avoidAllergens: ["peanut"],
      maxTotal: 300,
    });
    expect(limitsFromMessage("chinese food, I am allergic to soy")).toEqual({ avoidAllergens: ["soy"] });
    expect(limitsFromMessage("a vegetarian dinner without dairy under 350")).toEqual({ avoidAllergens: ["dairy"], maxTotal: 350 });
    expect(limitsFromMessage("make it two")).toEqual({});
  });

  it("only ever tightens when merged", () => {
    expect(mergeLimits({ avoidAllergens: ["soy"], maxTotal: 300 }, { avoidAllergens: ["egg"], maxTotal: 500 })).toEqual({
      avoidAllergens: ["egg", "soy"],
      maxTotal: 300,
    });
    expect(mergeLimits({}, {})).toEqual({});
  });
});

describe("decidePlace", () => {
  const pending = (over: Partial<PendingConfirmation> = {}): PendingConfirmation => ({
    confirmationId: "cnf_a",
    total: 450,
    requiredAcks: [],
    yeses: 1,
    previewSeq: 3,
    ...over,
  });

  it("refuses without a preview", () => {
    expect(decidePlace(null, "cnf_a", true).allow).toBe(false);
  });
  it("refuses without a yes from the person", () => {
    expect(decidePlace(pending({ yeses: 0 }), "cnf_a", false).allow).toBe(false);
    expect(decidePlace(pending(), "cnf_a", false).allow).toBe(false);
  });
  it("refuses a confirmation the person did not see", () => {
    expect(decidePlace(pending(), "cnf_other", true).allow).toBe(false);
  });
  it("allows after one yes for a normal order", () => {
    expect(decidePlace(pending(), "cnf_a", true)).toEqual({ allow: true, acknowledgements: [] });
  });
  it("needs a second yes above ₹2,000 and then sends the acknowledgement itself", () => {
    const p = pending({ total: 2450, requiredAcks: ["HIGH_VALUE", "OVER_BUDGET"] });
    const first = decidePlace(p, "cnf_a", true);
    expect(first.allow).toBe(false);
    expect(first.allow === false && first.askAgain).toBe(true);
    expect(decidePlace({ ...p, yeses: 2 }, "cnf_a", true)).toEqual({ allow: true, acknowledgements: ["HIGH_VALUE", "OVER_BUDGET"] });
  });
});
