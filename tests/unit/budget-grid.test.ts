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
