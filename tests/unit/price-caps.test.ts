import { describe, expect, it } from "vitest";
import { limitsFromMessage } from "@/agent/gates";
import { readPriceCap } from "@/lib/commerce/catalogue";

describe("price caps people write without ₹", () => {
  it.each([
    ["dosa, 300 max", 300],
    ["300 or less", 300],
    ["biryani 300 tops", 300],
    ["not more than 300", 300],
    ["no more than 300", 300],
    ["not over 300", 300],
    ["at most 300", 300],
    ["at the most 300", 300],
    ["300 se zyada nahi", 300],
    ["300 se upar mat", 300],
    ["my limit is 300", 300],
    ["limit of 300", 300],
    ["keep it 300", 300],
    ["keep it under 300", 300],
    ["cap it at 300", 300],
    ["300 ka budget", 300],
    ["300 ke andar paneer", 300],
    ["₹1,500 max", 1500],
  ])("%s → ₹%i cap in code", (text, cap) => {
    expect(limitsFromMessage(text).maxTotal).toBe(cap);
  });

  it.each(["delivered in 30 min", "not less than 300", "more than 300", "over 300 is fine", "300 metres away", "for 12 people", "2 plates please", "at least ₹200"])("%s sets no cap", (text) => {
    expect(limitsFromMessage(text).maxTotal).toBeUndefined();
  });
});

describe("a correction inside one message", () => {
  it.each([
    ["under 300, no wait, under 250", 250],
    ["biryani under ₹500, actually make it ₹400", 400],
    ["under 300 sorry I meant 200", 200],
    ["₹2 nahi 200", 200],
    ["under 200, actually make it 300", 300],
  ])("%s → the corrected ₹%i", (text, cap) => {
    const r = readPriceCap(text)!;
    expect(r.max).toBe(cap);
    expect(r.corrected).toBe(true);
    expect(limitsFromMessage(text).maxTotal).toBe(cap);
  });

  it("two caps without a correction mean the lower one", () => {
    expect(readPriceCap("under 300 and under 250")).toMatchObject({ max: 250, corrected: false });
    expect(readPriceCap("₹400 max, 350 tops")).toMatchObject({ max: 350, corrected: false });
  });

  it("a bare number after 'sorry' is not a cap when none was stated", () => {
    expect(readPriceCap("sorry I meant 2 biryanis")).toBeNull();
    expect(readPriceCap("sorry, 300")).toBeNull();
  });
});
