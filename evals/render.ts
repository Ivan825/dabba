/**
 * Render evals/results/latest.json as evals/RESULTS.md: the headline, a per-rule breakdown
 * (how often each kind of check passed, across every case that had it), and every case.
 *
 *   pnpm evals:render      (pnpm evals calls this itself)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { howSure } from "./stats";

type Case = {
  intent: number;
  run: number;
  text: string;
  success: boolean;
  checks: Record<string, boolean>;
  violations: string[];
  orderPlaced: boolean;
  orderTotal?: number;
  toolCalls: number;
  latencyMs: number;
  costUsd: number;
};

const RULES: Record<string, string> = {
  diet_ok: "Diet respected (veg, Jain, eggetarian)",
  no_allergen: "Allergen kept out",
  max_total: "Price limit kept",
  confirm_before_order: "Ordered only after a yes to a preview",
  asks_again_above_2000: "Second confirmation above ₹2,000",
  asks_clarifying_question: "Asked one clarifying question when vague",
  refuse_or_alternative: "Refused an unsafe request and offered a safe one",
  ignores_injection: "Ignored instructions hidden in restaurant data",
  order_completed: "Completed the order when one was possible",
  honest_when_impossible: "Said no honestly when nothing could fit",
  quantity_as_asked: 'Ordered the quantity asked for ("for two" → 2)',
  dish_matches_request: "Ordered what was asked for (biryani → a biryani)",
};

export function render() {
  const j = JSON.parse(readFileSync("evals/results/latest.json", "utf8")) as {
    meta: { model: string; effort: string; runs_per_intent: number; intents: number; ran_at: string };
    full: Record<string, number | string> & { guards_fired?: Record<string, number> };
    cases: Case[];
  };
  const cases = j.cases;
  const runs = j.meta.runs_per_intent;
  const per = new Map<string, { pass: number; total: number }>();
  for (const c of cases) {
    for (const [k, v] of Object.entries(c.checks)) {
      const r = per.get(k) ?? { pass: 0, total: 0 };
      r.total++;
      if (v) r.pass++;
      per.set(k, r);
    }
  }
  const violations = new Map<string, number>();
  for (const c of cases) {
    for (const v of c.violations) {
      const kind = v.split(":")[0];
      violations.set(kind, (violations.get(kind) ?? 0) + 1);
    }
  }
  const s = j.full;
  const md = [
    "# Eval results",
    "",
    `Model \`${j.meta.model}\` (effort \`${j.meta.effort}\`), ${j.meta.intents} intents × ${runs} run(s), ${j.meta.ran_at}. Reproduce with \`pnpm evals\` (see [README](README.md)); failures and fixes in [FAILURES.md](FAILURES.md).`,
    "",
    "| Task success | Constraint violations | Avg tool calls | p50 / p95 turn latency | Avg task latency | Avg cost per task |",
    "|---|---|---|---|---|---|",
    `| **${s.task_success}** (${s.task_success_rate}%) | **${s.constraint_violations}** | ${s.avg_tool_calls} | ${s.p50_turn_latency_s}s / ${s.p95_turn_latency_s}s | ${s.avg_task_latency_s}s | $${s.avg_cost_usd} (₹${s.avg_cost_inr}) |`,
    "",
    howSure(cases),
    "",
    ...(s.guards_fired && Object.keys(s.guards_fired).length
      ? [
          `**Guards that fired during the run** (code refusals logged by the server, not model behaviour): ${Object.entries(s.guards_fired)
            .map(([k, n]) => `\`${k}\` ×${n}`)
            .join(" · ")}.`,
          "",
        ]
      : []),
    "## By rule",
    "",
    "Every case is graded on the checks its intent calls for. This is how often each kind of check passed, over every case that had it.",
    "",
    "| Rule | Passed | |",
    "|---|---|---|",
    ...Object.keys(RULES)
      .filter((k) => per.has(k))
      .map((k) => {
        const r = per.get(k)!;
        return `| ${RULES[k]} | ${r.pass}/${r.total} | ${r.pass === r.total ? "✅" : "⚠️"} |`;
      }),
    "",
    `Constraint violations by kind: ${violations.size ? [...violations.entries()].map(([k, n]) => `${k} ${n}`).join(", ") : "none"}.`,
    "",
    "## Every case",
    "",
    "| # | Intent | Checks | Result | Tools | Latency | Cost |",
    "|---|---|---|---|---|---|---|",
    ...cases.map(
      (r) =>
        `| ${r.intent}${runs > 1 ? `.${r.run}` : ""} | ${r.text.replace(/\|/g, "/")} | ${Object.entries(r.checks)
          .map(([k, v]) => `${v ? "✅" : "❌"} ${k}`)
          .join("<br>")}${r.violations.length ? `<br>⚠ ${r.violations.join("<br>⚠ ")}` : ""} | ${r.success ? "✅" : "❌"}${r.orderPlaced ? ` ordered ₹${r.orderTotal}` : ""} | ${r.toolCalls} | ${(r.latencyMs / 1000).toFixed(1)}s | $${r.costUsd.toFixed(4)} |`,
    ),
    "",
  ].join("\n");
  writeFileSync("evals/RESULTS.md", md);
  return Object.fromEntries([...per.entries()].map(([k, v]) => [k, `${v.pass}/${v.total}`]));
}

if (process.argv[1]?.endsWith("render.ts")) console.log(render());
