import { describe, expect, it } from "vitest";
import { applyMessageLimits, limitsFromMessage, limitsFromTurn } from "@/agent/gates";
import { correctWord } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("negated 'extra spicy' caps, never raises", () => {
  it.each(["not extra spicy", "nothing extra spicy", "no extra spicy", "don't want extra spicy", "not crazy spicy", "chicken curry, not extra spicy"])("%s → at most 3", (t) => {
    const l = limitsFromMessage(t);
    expect(l.maxSpice).toBe(3);
    expect(l.minSpice).toBeUndefined();
  });
  it("'not really spicy' → mild", () => expect(limitsFromMessage("not really spicy").maxSpice).toBe(2));
  it("'extra spicy' is still the hottest", () => expect(limitsFromMessage("extra spicy").minSpice).toBe(5));
});

describe("'hot' meaning temperature sets no spice", () => {
  it.each(["piping hot idli", "hot gulab jamun", "hot chocolate", "hot dal", "served hot", "keep it hot", "something hot for the cold weather"])("%s", (t) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice ?? 1).toBe(1);
    expect(l.maxSpice).toBeUndefined();
  });
  it.each([["hot and spicy", 4], ["very hot", 5], ["hot", 4]] as const)("'%s' is still heat", (t, n) => expect(limitsFromMessage(t).minSpice).toBe(n));
});

describe("a per-person budget follows the headcount", () => {
  it("'under 200 each' then 'we are two' (answering how many) → ₹400; a friend joining → ₹600", () => {
    let l = applyMessageLimits({}, limitsFromTurn("something under 200 each", "")).limits;
    expect(l.maxTotal).toBe(200);
    const two = applyMessageLimits(l, limitsFromTurn("we are two", "How many people are eating?"));
    expect(two.limits.maxTotal).toBe(400);
    expect(two.raisedPrice).toEqual({ from: 200, to: 400 });
    l = applyMessageLimits(two.limits, limitsFromTurn("one more friend is joining", "")).limits;
    expect(l.maxTotal).toBe(600);
  });
  it.each(["for 2", "2", "do log"])("'%s' answering 'how many people?' is the headcount", (t) => expect(limitsFromTurn(t, "For how many people?").people).toBe(2));
  it("a bare '2' with no question is not a headcount", () => expect(limitsFromTurn("2", "Here you go.").people).toBeUndefined());
  it("a new total drops the per-person reading", () => expect(applyMessageLimits({ perPerson: 200, maxTotal: 400, people: 2 }, limitsFromTurn("under 500", "")).limits).toEqual({ maxTotal: 500, people: 2 }));
});

describe("foods no menu has are never 'corrected' into another dish", () => {
  const vocab = new Set(["chole", "chaat", "chikki", "puri", "roll", "south", "paneer", "biryani", "dosa"]);
  it.each(["coffee", "cake", "naan", "roti", "chai", "soup"])("%s", (w) => expect(correctWord(w, vocab)).toBeNull());
  it.each([["panner", "paneer"], ["biriyani", "biryani"]] as const)("a real typo is still fixed: %s → %s", (w, fixed) => expect(correctWord(w, vocab)).toBe(fixed));
});
