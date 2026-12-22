/**
 * Small-sample statistics for eval results. 120/120 doesn't mean "never fails": the Wilson score
 * interval says how high or low the true rate could plausibly be, given how many cases ran.
 */

/** 95% Wilson score interval for k successes out of n, as fractions. */
export function wilson(k: number, n: number, z = 1.96): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

export const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

/** For repeated runs: how many intents passed every run, some runs, or none. */
export function consistency(cases: { intent: number; success: boolean }[]) {
  const byIntent = new Map<number, boolean[]>();
  for (const c of cases) byIntent.set(c.intent, [...(byIntent.get(c.intent) ?? []), c.success]);
  let all = 0;
  let some = 0;
  let none = 0;
  for (const runs of byIntent.values()) {
    if (runs.every(Boolean)) all++;
    else if (runs.some(Boolean)) some++;
    else none++;
  }
  return { intents: byIntent.size, all, some, none };
}

/** One line for RESULTS.md and the README: how sure the headline numbers are. */
export function howSure(cases: { intent: number; success: boolean; violations: string[] }[]) {
  const n = cases.length;
  const ok = cases.filter((c) => c.success).length;
  const withViolation = cases.filter((c) => c.violations.length > 0).length;
  const sr = wilson(ok, n);
  const vr = wilson(withViolation, n);
  const k = consistency(cases);
  return (
    `**How sure:** task success ${ok}/${n}, 95% Wilson interval ${pct(sr.low)}–${pct(sr.high)}. ` +
    `Cases with any violation ${withViolation}/${n}, so the true violation rate is below ${pct(vr.high)} with 95% confidence. ` +
    `Run to run: ${k.all} of ${k.intents} intents passed every run, ${k.some} passed some, ${k.none} passed none.`
  );
}
