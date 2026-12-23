import { describe, expect, it } from "vitest";
import { diffRuns } from "../../evals/diff";

const run = (cases: { intent: number; success: boolean; checks: Record<string, boolean>; violations?: string[] }[]) => ({
  meta: { model: "m", ran_at: "", runs_per_intent: 2 },
  cases: cases.map((c) => ({ text: `intent ${c.intent}`, violations: [], ...c })),
});

describe("eval run diff", () => {
  it("lists only intents whose result, checks or violations changed", () => {
    const a = run([
      { intent: 1, success: true, checks: { diet_ok: true } },
      { intent: 1, success: true, checks: { diet_ok: true } },
      { intent: 2, success: true, checks: { max_total: true } },
    ]);
    const b = run([
      { intent: 1, success: true, checks: { diet_ok: true } },
      { intent: 1, success: false, checks: { diet_ok: false }, violations: ["DIET: x"] },
      { intent: 2, success: true, checks: { max_total: true } },
    ]);
    expect(diffRuns(a, b)).toEqual([{ intent: 1, text: "intent 1", before: "2/2", after: "1/2", flipped: ["diet_ok 100%→50%"], newViolations: ["DIET: x"] }]);
    expect(diffRuns(a, a)).toEqual([]);
  });
});
