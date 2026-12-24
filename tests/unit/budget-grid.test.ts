import { describe, expect, it } from "vitest";
import { limitsFromMessage } from "@/agent/gates";

/**
 * A grid for the money rule, like the allergy grid: every amount in every way people state a
 * limit must set exactly that cap in code, inside a food request. Floors, times, distances and
 * head-counts must set none.
 */
const AMOUNTS = [150, 300, 450, 999, 1500];
const CAPS: ((n: number) => string)[] = [
  (n) => `biryani under ${n}`,
  (n) => `biryani under ₹${n}`,
  (n) => `biryani below rs ${n}`,
  (n) => `biryani within ${n} rupees`,
  (n) => `biryani, ${n} max`,
  (n) => `biryani ${n} or less`,
  (n) => `biryani, ${n} tops`,
  (n) => `biryani, not more than ${n}`,
  (n) => `biryani, no more than ${n}`,
  (n) => `biryani, at most ${n}`,
  (n) => `biryani, my limit is ${n}`,
  (n) => `biryani, keep it ${n}`,
  (n) => `biryani for ${n} rupees`,
  (n) => `biryani ${n} rs mein`,
  (n) => `biryani ${n} ke andar`,
  (n) => `biryani ${n} tak`,
  (n) => `biryani ${n} se zyada nahi`,
  (n) => `biryani around ${n}`,
  (n) => `biryani, budget ${n}`,
  (n) => `biryani, can spend up to ${n}`,
];
const NOT_CAPS: ((n: number) => string)[] = [
  (n) => `biryani, at least ₹${n}`,
  (n) => `biryani, not less than ${n}`,
  (n) => `biryani over ${n} is fine`,
];

describe("price limits are read in code, every way they're said", () => {
  const rows = AMOUNTS.flatMap((n) => CAPS.map((s) => [s(n), n] as const));
  it(`all ${rows.length} sentences set exactly the stated cap`, () => {
    const wrong = rows.filter(([t, n]) => limitsFromMessage(t).maxTotal !== n).map(([t]) => `${t} → ${limitsFromMessage(t).maxTotal}`);
    expect(wrong).toEqual([]);
  });
  it("floors, times, distances and people set no cap", () => {
    const quiet = [...AMOUNTS.flatMap((n) => NOT_CAPS.map((s) => s(n))), "biryani in 30 min", "biryani for 12 people", "biryani 300 metres away", "biryani about 300 calories"];
    const wrong = quiet.filter((t) => limitsFromMessage(t).maxTotal != null).map((t) => `${t} → ${limitsFromMessage(t).maxTotal}`);
    expect(wrong).toEqual([]);
  });
});

describe("negated and number-first limits", () => {
  const NEG = ["don't spend", "do not spend", "I won't pay", "I can't go", "it shouldn't cost", "nothing", "no dish", "never", "please don't go", "we can't spend", "don't want to spend", "I don't want to pay", "not", "won't go"];
  const CMP = ["more than", "above", "over"];
  const AMT = ["300", "₹300", "rs 300", "300 rupees"];
  it(`all ${NEG.length * CMP.length * AMT.length} negated limits cap at ₹300`, () => {
    const wrong = NEG.flatMap((n) => CMP.flatMap((c) => AMT.map((a) => `biryani, ${n} ${c} ${a}`))).filter((t) => limitsFromMessage(t).maxTotal !== 300);
    expect(wrong).toEqual([]);
  });
  it("'exceed' and Hinglish-free forms too", () => {
    for (const t of ["dinner, it shouldn't exceed ₹400", "don't exceed 400", "must not exceed 400 rupees"]) expect(limitsFromMessage(t).maxTotal, t).toBe(400);
  });
  it("number-first statements cap", () => {
    for (const t of ["300 is my limit", "300 is my hard stop", "300 is the max", "300 is my budget", "300 is all I have", "₹300 is my limit", "I have only 300", "I only have ₹300", "sirf 300 hai", "mere paas 300 hai"]) expect(limitsFromMessage(`paneer, ${t}`).maxTotal, t).toBe(300);
  });
  it("counts, times and people stay quantities", () => {
    for (const t of ["don't add more than 10 pieces", "nothing over 30 min", "not more than 12 people", "I have only 3 people"]) expect(limitsFromMessage(t).maxTotal, t).toBeUndefined();
  });
});

describe("changing the budget with a bare number", () => {
  it.each(["set my limit to 400", "change my budget to 400", "update the limit to 400", "raise my budget to 400", "my limit is now 400", "new budget 400", "I've only got 400 to spend", "I only got 400", "budget hai 400", "budget 400 rakho"])("%s → ₹400", (t) => {
    expect(limitsFromMessage(t).maxTotal).toBe(400);
  });
  it("'kuch chatpata' is a spice wish, not a dish", () => {
    expect(limitsFromMessage("kuch chatpata").minSpice).toBeGreaterThanOrEqual(3);
  });
});

describe("amounts in k and in words", () => {
  it.each([
    ["under 2k", 2000], ["budget 2k", 2000], ["2k tak", 2000], ["under 1.5k", 1500], ["party food for 10 under 5k", 5000],
    ["under three hundred", 300], ["keep it under a thousand", 1000], ["under two fifty", 250], ["fifteen hundred max", 1500],
    ["my budget: 300", 300], ["INR 300 budget", 300], ["max. 400", 400], ["<300", 300], ["under two hundred and fifty", 250],
  ])("%s → ₹%i", (t, n) => {
    expect(limitsFromMessage(t).maxTotal).toBe(n);
  });
  it("non-prices stay non-prices", () => {
    for (const t of ["5k run then food", "biryani for two", "two fifty-gram packs"]) expect(limitsFromMessage(t).maxTotal, t).toBeUndefined();
  });
});

describe("'for N' as a price", () => {
  it("'masala dosa for 300' caps; 'for 3 people' / 'for 30 min' don't", () => {
    expect(limitsFromMessage("masala dosa for 300").maxTotal).toBe(300);
    expect(limitsFromMessage("biryani for ₹450").maxTotal).toBe(450);
    for (const t of ["dosa for 3 people", "dosa for 30 min", "biryani for 2", "party for 150 guests"]) expect(limitsFromMessage(t).maxTotal, t).toBeUndefined();
  });
});
