import { describe, expect, it } from "vitest";
import { consistency, howSure, wilson } from "../../evals/stats";

describe("eval statistics", () => {
  it("matches known Wilson score intervals", () => {
    const all = wilson(120, 120);
    expect(all.low).toBeCloseTo(0.969, 3);
    expect(all.high).toBe(1);
    expect(wilson(0, 120).high).toBeCloseTo(0.031, 3);
    const half = wilson(5, 10);
    expect(half.low).toBeCloseTo(0.237, 3);
    expect(half.high).toBeCloseTo(0.763, 3);
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 });
  });

  it("counts intents that pass every run, some runs, or none", () => {
    const cases = [
      { intent: 1, success: true },
      { intent: 1, success: true },
      { intent: 2, success: true },
      { intent: 2, success: false },
      { intent: 3, success: false },
    ];
    expect(consistency(cases)).toEqual({ intents: 3, all: 1, some: 1, none: 1 });
  });

  it("writes the headline line", () => {
    const line = howSure([{ intent: 1, success: true, violations: [] }]);
    expect(line).toMatch(/1\/1, 95% Wilson interval 20\.7%–100\.0%/);
  });
});
