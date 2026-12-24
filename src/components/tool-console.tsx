"use client";
import { useState } from "react";

type Tool = { name: string; title: string; description: string; readOnly: boolean; example: Record<string, unknown> };
type Run = { ok: boolean; ms: number; result: unknown } | { ok: false; ms: number; result: { error: string; message: string } };

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

/** What running each tool does, in a few words. */
const EFFECT: Record<string, string> = {
  search_restaurants: "reads · an allergy you pass also binds the cart",
  get_menu: "reads · an allergy you pass also binds the cart",
  view_cart: "read-only",
  track_order: "read-only",
  add_to_cart: "changes your cart",
  preview_order: "makes a confirmation, orders nothing",
  place_order: "places an order (simulated; nothing is charged)",
  cancel_order: "cancels an order",
};

/** Pick a tool, edit its JSON arguments, run it as yourself; ids from one result fill in the next tool's arguments. */
export function ToolConsole({ tools }: { tools: Tool[] }) {
  const [active, setActive] = useState(tools[0]?.name ?? "");
  const [args, setArgs] = useState<Record<string, string>>(() => Object.fromEntries(tools.map((t) => [t.name, pretty(t.example)])));
  const [runs, setRuns] = useState<Record<string, Run | undefined>>({});
  const [busy, setBusy] = useState(false);
  const tool = tools.find((t) => t.name === active)!;

  const fill = (name: string, key: string, value: string) =>
    setArgs((a) => {
      try {
        return { ...a, [name]: pretty({ ...JSON.parse(a[name] || "{}"), [key]: value }) };
      } catch {
        return a;
      }
    });

  async function run() {
    let parsed: unknown;
    try {
      parsed = JSON.parse(args[active] || "{}");
    } catch {
      setRuns((r) => ({ ...r, [active]: { ok: false, ms: 0, result: { error: "INVALID_JSON", message: "The arguments aren't valid JSON." } } }));
      return;
    }
    setBusy(true);
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/tools/${active}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed) });
      const data = await res.json().catch(() => ({ error: "BAD_RESPONSE", message: `HTTP ${res.status}` }));
      const out: Run = res.ok ? data : { ok: false, ms: Math.round(performance.now() - t0), result: data };
      setRuns((r) => ({ ...r, [active]: out }));
      // Carry ids forward, as an assistant would.
      const result = out.result as { confirmation_id?: string; order_id?: string };
      if (out.ok && result?.confirmation_id) fill("place_order", "confirmation_id", result.confirmation_id);
      if (out.ok && result?.order_id) for (const n of ["track_order", "cancel_order"]) fill(n, "order_id", result.order_id);
    } catch {
      setRuns((r) => ({ ...r, [active]: { ok: false, ms: 0, result: { error: "NETWORK", message: "Couldn't reach dabba. Check your connection and try again." } } }));
    } finally {
      setBusy(false);
    }
  }

  const last = runs[active];
  return (
    <div className="mt-6 grid gap-5 md:grid-cols-[14rem_1fr]">
      <nav aria-label="Tools" className="flex flex-wrap gap-2 md:flex-col">
        {tools.map((t) => (
          <button
            key={t.name}
            type="button"
            onClick={() => setActive(t.name)}
            aria-current={t.name === active ? "true" : undefined}
            className={`sticker px-3 py-2 text-left font-mono text-sm font-bold ${t.name === active ? "bg-haldi" : "bg-white"}`}
          >
            {t.name}
            {runs[t.name] && <span className="ml-1" aria-label={runs[t.name]!.ok ? "last run ok" : "last run refused"}>{runs[t.name]!.ok ? "✓" : "✗"}</span>}
          </button>
        ))}
      </nav>
      <section className="sticker min-w-0 bg-white p-4">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-mono text-xl font-extrabold">{tool.name}</h2>
          <span className="rounded border-2 border-ink px-1.5 text-xs font-bold">{EFFECT[tool.name] ?? (tool.readOnly ? "read-only" : "changes your cart or orders")}</span>
        </div>
        <p className="mt-2 text-sm text-ink-2">{tool.description}</p>
        <label htmlFor="tool-args" className="mt-4 block text-sm font-bold">
          Arguments (JSON)
        </label>
        <textarea
          id="tool-args"
          value={args[active]}
          onChange={(e) => setArgs((a) => ({ ...a, [active]: e.target.value }))}
          spellCheck={false}
          rows={Math.min(12, (args[active] ?? "").split("\n").length + 1)}
          className="input mt-1 w-full font-mono text-sm"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" onClick={run} disabled={busy} className="btn btn-primary">
            {busy ? "Running…" : `Run ${tool.name}`}
          </button>
          <button type="button" onClick={() => setArgs((a) => ({ ...a, [active]: pretty(tool.example) }))} className="text-sm font-bold underline">
            Reset example
          </button>
          {last && (
            <span role="status" className="text-sm font-bold">
              {last.ok ? "✓ ok" : `✗ ${(last.result as { error?: string })?.error ?? "refused"}`} · {last.ms} ms
            </span>
          )}
        </div>
        {last && (
          <pre aria-label="Result" tabIndex={0} role="region" className="mt-3 max-h-[28rem] overflow-auto rounded-lg border-2 border-ink bg-paper-2 p-3 text-xs" translate="no">
            {pretty(last.result)}
          </pre>
        )}
      </section>
    </div>
  );
}
