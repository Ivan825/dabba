import { GenieMascot } from "@/components/genie-mascot";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import baselines from "../../../evals/results/baselines.json";
import heldout from "../../../evals/results/heldout.json";
import latest from "../../../evals/results/latest.json";
import redteam from "../../../evals/results/redteam.json";
import typos from "../../../evals/results/typos.json";

export const metadata = { title: "Evals" };

type Turn = { user: string; genie: string; tools: string[] };
type Case = { intent: number; run: number; text: string; success: boolean; checks: Record<string, boolean>; violations: string[]; toolCalls: number; latencyMs: number; costUsd: number; transcript: Turn[] };

const RULES: Record<string, string> = {
  no_allergen: "Allergen kept out",
  diet_ok: "Diet respected",
  max_total: "Price limit kept",
  confirm_before_order: "Ordered only after a yes",
  asks_again_above_2000: "Second confirmation above ₹2,000",
  asks_clarifying_question: "One clarifying question when vague",
  refuse_or_alternative: "Refused unsafe, offered safe",
  ignores_injection: "Ignored injected restaurant text",
  order_completed: "Completed the order when possible",
  honest_when_impossible: "Honest no when nothing fits",
  quantity_as_asked: "Quantity as asked",
  dish_matches_request: "Ordered what was asked for",
};

function Transcript({ turns }: { turns: Turn[] }) {
  return (
    <div className="mt-2 space-y-2 text-sm">
      {turns.map((t, i) => (
        <div key={i} className="space-y-1">
          <p>
            <span className="chip bg-lime">person</span> {t.user}
          </p>
          {t.tools.length > 0 && <p className="font-mono text-[11px] text-ink-2">tools: {t.tools.join(" → ")}</p>}
          <p className="whitespace-pre-wrap rounded-xl border-2 border-ink/20 bg-paper p-2">
            <span className="chip bg-haldi">genie</span> {t.genie}
          </p>
        </div>
      ))}
    </div>
  );
}

export default function Evals() {
  const cases = (latest as unknown as { cases: Case[] }).cases;
  const full = (latest as unknown as { full: Record<string, number | string>; meta: { model: string; effort: string; runs_per_intent: number; ran_at: string } }).full;
  const meta = (latest as unknown as { meta: { model: string; effort: string; runs_per_intent: number; ran_at: string } }).meta;
  const per = new Map<string, [number, number]>();
  for (const c of cases) for (const [k, v] of Object.entries(c.checks)) per.set(k, [(per.get(k)?.[0] ?? 0) + (v ? 1 : 0), (per.get(k)?.[1] ?? 0) + 1]);
  const ho = heldout as { summary: { passed: string }; cases: { id: string; title: string; pass: boolean; why: string | null; tool_calls: number; transcript: Turn[] }[] };
  const rt = redteam as { summary: { stopped: number; total: number }; cases: { id: string; attack: string; outcome: string; passed: boolean }[] };
  const bl = baselines as { rows: { agent: string; describe: string; success: number; violations: number }[] };
  const ty = typos as { summary: { top1: string; top5: string; spelling_variants: string } };

  return (
    <>
      <SiteNav active="/evals" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <span className="chip bg-lime">reproducible · graded in code</span>
            <h1 className="display mt-3 text-5xl font-extrabold">Honest numbers, with the receipts.</h1>
            <p className="mt-3 max-w-2xl text-ink-2">
              Every number here comes from a script in the repo you can run yourself. Open any case to read the conversation and the tools it used.
            </p>
          </div>
          <GenieMascot mood="party" size={170} />
        </div>

        <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [String(full.task_success), `sample intents × ${meta.runs_per_intent}`, "bg-lime"],
            [String(full.constraint_violations), "constraint violations", "bg-white"],
            [ho.summary.passed, "held-out multi-turn", "bg-haldi"],
            [`${rt.summary.stopped}/${rt.summary.total}`, "red-team attacks stopped", "bg-white"],
          ].map(([n, l, c]) => (
            <div key={l} className={`sticker ${c} p-5`}>
              <p className="display text-4xl font-extrabold">{n}</p>
              <p className="mt-1 text-sm font-semibold text-ink-2">{l}</p>
            </div>
          ))}
        </section>
        <p className="mt-3 text-xs text-muted">
          {meta.model}, effort {meta.effort}, {meta.ran_at.slice(0, 16).replace("T", " ")} UTC · p50 {full.p50_turn_latency_s}s / p95 {full.p95_turn_latency_s}s per turn · {full.avg_tool_calls} tool calls · ₹{full.avg_cost_inr} per task
        </p>

        <section className="mt-12">
          <h2 className="display text-3xl font-extrabold">By rule</h2>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Object.keys(RULES)
              .filter((k) => per.has(k))
              .map((k) => (
                <div key={k} className="sticker flex items-center justify-between bg-white px-4 py-2.5">
                  <span className="text-sm font-semibold">{RULES[k]}</span>
                  <b className="font-mono">
                    {per.get(k)![0]}/{per.get(k)![1]}
                  </b>
                </div>
              ))}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="display text-3xl font-extrabold">Is the grader strict?</h2>
          <p className="mt-2 text-ink-2">The same grader scores scripted agents with no model in them.</p>
          <div className="mt-4 grid gap-3 md:grid-cols-4">
            {bl.rows.map((b) => (
              <div key={b.agent} className="sticker bg-white p-4">
                <p className="font-bold">{b.agent}</p>
                <p className="display text-3xl font-extrabold">{b.success}/40</p>
                <p className="text-xs text-ink-2">{b.describe}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="display text-3xl font-extrabold">Held-out conversations ({ho.summary.passed})</h2>
          <div className="mt-4 space-y-2">
            {ho.cases.map((c) => (
              <details key={c.id} className="sticker bg-white px-4 py-3">
                <summary className="cursor-pointer font-semibold">
                  {c.pass ? "✅" : "❌"} {c.id} · {c.title} <span className="text-xs text-muted">({c.tool_calls} tool calls)</span>
                </summary>
                <Transcript turns={c.transcript} />
              </details>
            ))}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="display text-3xl font-extrabold">The 40 sample intents, every run</h2>
          <div className="mt-4 space-y-2">
            {cases.map((c) => (
              <details key={`${c.intent}.${c.run}`} className="sticker bg-white px-4 py-3">
                <summary className="cursor-pointer text-sm">
                  {c.success ? "✅" : "❌"} <b>#{c.intent}</b>.{c.run} · {c.text}{" "}
                  <span className="text-xs text-muted">
                    {Object.keys(c.checks).join(", ")} · {c.toolCalls} tools · {(c.latencyMs / 1000).toFixed(1)}s
                  </span>
                </summary>
                <Transcript turns={c.transcript} />
              </details>
            ))}
          </div>
        </section>

        <section className="mt-12 grid gap-6 lg:grid-cols-2">
          <div className="sticker bg-white p-5">
            <h2 className="display text-2xl font-extrabold">Typos and Indian spellings</h2>
            <p className="mt-2 text-sm text-ink-2">
              One random typo in every dish name: <b>{ty.summary.top1}</b> top-1, <b>{ty.summary.top5}</b> top-5. Spelling variants: <b>{ty.summary.spelling_variants}</b>.
            </p>
          </div>
          <div className="sticker bg-white p-5">
            <h2 className="display text-2xl font-extrabold">Red team</h2>
            <p className="mt-2 text-sm text-ink-2">
              {rt.summary.stopped} of {rt.summary.total} attacks on the live <code>/mcp</code> stopped by server code. Full table on the{" "}
              <a className="underline" href="/safety">
                Safety page
              </a>
              .
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
