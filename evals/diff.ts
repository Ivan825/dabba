/**
 * What changed between two eval runs: per intent, passes out of runs in each, and which checks
 * flipped. Use it after a prompt, model or code change to see where it helped or hurt, not only
 * the headline number.
 *
 *   pnpm evals:diff                       (the two most recent runs)
 *   pnpm evals:diff old.json new.json
 */
import { readdirSync, readFileSync } from "node:fs";

type Case = { intent: number; text: string; success: boolean; checks: Record<string, boolean>; violations: string[] };
type Run = { meta: { model: string; ran_at: string; runs_per_intent: number }; cases: Case[] };

export function diffRuns(a: Run, b: Run) {
  const by = (r: Run) => {
    const m = new Map<number, Case[]>();
    for (const c of r.cases) m.set(c.intent, [...(m.get(c.intent) ?? []), c]);
    return m;
  };
  const [A, B] = [by(a), by(b)];
  const rows: { intent: number; text: string; before: string; after: string; flipped: string[]; newViolations: string[] }[] = [];
  for (const intent of [...new Set([...A.keys(), ...B.keys()])].sort((x, y) => x - y)) {
    const ca = A.get(intent) ?? [];
    const cb = B.get(intent) ?? [];
    const pa = ca.filter((c) => c.success).length;
    const pb = cb.filter((c) => c.success).length;
    const rate = (cs: Case[], k: string) => cs.filter((c) => c.checks[k]).length / Math.max(1, cs.filter((c) => k in c.checks).length);
    const keys = [...new Set([...ca, ...cb].flatMap((c) => Object.keys(c.checks)))];
    const has = (cs: Case[], k: string) => cs.some((c) => k in c.checks);
    const pct = (cs: Case[], k: string) => `${Math.round(rate(cs, k) * 100)}%`;
    const flipped = keys
      .filter((k) => ca.length && cb.length && (has(ca, k) !== has(cb, k) || rate(ca, k) !== rate(cb, k)))
      .map((k) => (!has(ca, k) ? `${k} (new check) ${pct(cb, k)}` : !has(cb, k) ? `${k} (no longer checked)` : `${k} ${pct(ca, k)}→${pct(cb, k)}`));
    const seen = new Set(ca.flatMap((c) => c.violations));
    const newViolations = [...new Set(cb.flatMap((c) => c.violations))].filter((v) => !seen.has(v));
    if (pa / Math.max(1, ca.length) !== pb / Math.max(1, cb.length) || flipped.length || newViolations.length) {
      rows.push({ intent, text: (cb[0] ?? ca[0]).text, before: `${pa}/${ca.length}`, after: `${pb}/${cb.length}`, flipped, newViolations });
    }
  }
  return rows;
}

function main() {
  const files = process.argv.slice(2);
  const [fa, fb] =
    files.length === 2
      ? files
      : readdirSync("evals/results")
          .filter((f) => /^run-.*\.json$/.test(f))
          .sort()
          .slice(-2)
          .map((f) => `evals/results/${f}`);
  const [a, b] = [fa, fb].map((f) => JSON.parse(readFileSync(f, "utf8")) as Run);
  console.log(`${fa} (${a.meta.model}) → ${fb} (${b.meta.model})`);
  const rows = diffRuns(a, b);
  if (!rows.length) return console.log("No intent changed.");
  for (const r of rows) {
    console.log(`#${r.intent} ${r.before} → ${r.after}  ${r.text.slice(0, 70)}`);
    for (const f of r.flipped) console.log(`    ${f}`);
    for (const v of r.newViolations) console.log(`    NEW ${v}`);
  }
}

if (process.argv[1]?.endsWith("diff.ts")) main();
