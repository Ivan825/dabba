import { describe, expect, it } from "vitest";
import { budgetAnswer, limitsFromMessage, limitsFromTurn } from "@/agent/gates";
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

describe("amounts with a rupee word, rough amounts, and a bare answer to a budget question", () => {
  it.each([
    ["300 rs mein kuch", 300],
    ["300 rupaye mein", 300],
    ["biryani in 300 rupees", 300],
    ["something for 300 rupees", 300],
    ["dosa 200 rs", 200],
    ["300 bucks", 300],
    ["around 300", 300],
    ["approx 300", 300],
    ["about 250 for two", 250],
    ["lagbhag 400", 400],
  ])("%s → ₹%i cap in code", (text, cap) => {
    expect(limitsFromMessage(text).maxTotal).toBe(cap);
  });

  it.each(["around 30 min", "about 300 calories", "approx 2 km away", "for 300 people", "300 metres"])("%s sets no cap", (text) => {
    expect(limitsFromMessage(text).maxTotal).toBeUndefined();
  });

  it("a bare amount right after Genie asked for a budget is the cap; otherwise it means nothing", () => {
    const asked = "Sure! What's your budget for dinner?";
    for (const [t, n] of [["300", 300], ["₹450", 450], ["500 tak", 500], ["around 350", 350], ["rs 200", 200]] as const) expect(limitsFromTurn(t, asked).maxTotal, t).toBe(n);
    expect(limitsFromTurn("300", "Here are some biryanis. Want one?").maxTotal).toBeUndefined();
    expect(limitsFromTurn("2 biryanis", asked).maxTotal).toBeUndefined();
    expect(budgetAnswer("300", "kitna budget hai aapka?")).toBe(300);
    expect(budgetAnswer("300", undefined)).toBeUndefined();
  });
});
