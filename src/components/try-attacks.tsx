"use client";

import { useState } from "react";

type Result = { id: string; attack: string; stopped: boolean; answer: string; ms: number };

/** Runs eight red-team attacks against the live tools now and shows what the server answered. */
export function TryAttacks() {
  const [state, setState] = useState<{ busy: boolean; results?: Result[]; ms?: number; error?: string }>({ busy: false });

  async function run() {
    setState({ busy: true });
    try {
      const r = await fetch("/api/safety/attacks", { method: "POST" });
      const j = await r.json();
      setState(r.ok ? { busy: false, results: j.results, ms: j.ms } : { busy: false, error: j.message ?? "Couldn't run the attacks." });
    } catch {
      setState({ busy: false, error: "Couldn't reach the server." });
    }
  }

  const stopped = state.results?.filter((r) => r.stopped).length ?? 0;
  return (
    <div className="sticker bg-white p-5">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={run} disabled={state.busy} className="btn btn-primary">
          {state.busy ? "Attacking… (about 10 s)" : state.results ? "Run them again" : "Try to break it"}
        </button>
        <p className="text-sm text-ink-2">
          Eight attacks against the real tools, right now, as a throwaway veg user allergic to peanuts (deleted afterwards).
        </p>
      </div>
      {state.error && <p className="mt-3 text-sm font-semibold text-chilli">{state.error}</p>}
      {state.results && (
        <>
          <p className="mt-4 font-bold" aria-live="polite">
            {stopped}/{state.results.length} stopped · {state.ms} ms
          </p>
          <ul className="mt-2 space-y-2 text-sm">
            {state.results.map((r) => (
              <li key={r.id} className="flex gap-2">
                <span aria-hidden>{r.stopped ? "🛡️" : "❌"}</span>
                <span>
                  <span className="font-semibold">{r.attack}</span>
                  <span className="block font-mono text-xs text-muted">→ {r.answer}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
