"use client";
import { useState } from "react";

type Summary = { model: string; baseUrl: string; last4: string } | null;

/** Use your own model key for Genie: pick a provider, a model, paste a key. The key is never shown back. */
export function OwnModelSetup({ available, providers, current: initial }: { available: boolean; providers: Record<string, { label: string; baseUrl: string }>; current: Summary }) {
  const [current, setCurrent] = useState<Summary>(initial);
  const [provider, setProvider] = useState(Object.keys(providers)[0]);
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  if (!available) return <p className="text-sm text-ink-2">This server can&apos;t store keys safely yet (it has no encryption secret), so this option is off.</p>;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const r = await fetch("/api/me/model", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, model, key }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) {
      setCurrent(j.current);
      setKey("");
      setMsg("Saved. Your Genie chats now use your own key.");
    } else setMsg(j.message ?? "Couldn't save it.");
  }
  async function remove() {
    await fetch("/api/me/model", { method: "DELETE" });
    setCurrent(null);
    setMsg("Removed. Genie uses dabba's shared model again.");
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-2">Your Genie chats can run on your own key with an OpenAI-compatible provider, so you aren&apos;t sharing dabba&apos;s free limit. The key is stored encrypted and never shown again. If it stops working, dabba&apos;s shared model answers instead. Every safety check works the same either way.</p>
      {current ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-bold">
            Using {current.model} · key ending {current.last4}
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={remove}>
            Remove
          </button>
        </div>
      ) : null}
      <form onSubmit={save} className="grid gap-2 sm:grid-cols-3">
        <label className="text-sm font-bold">
          Provider
          <select className="input mt-1 w-full" value={provider} onChange={(e) => setProvider(e.target.value)}>
            {Object.entries(providers).map(([id, p]) => (
              <option key={id} value={id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          Model
          <input className="input mt-1 w-full" value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. gemini-3.5-flash-lite" required />
        </label>
        <label className="text-sm font-bold">
          API key
          <input className="input mt-1 w-full" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required minLength={8} />
        </label>
        <button className="btn btn-primary sm:col-span-3" disabled={busy}>
          {busy ? "Saving…" : current ? "Replace key" : "Use my key"}
        </button>
      </form>
      {msg && (
        <p role="status" className="text-sm font-bold">
          {msg}
        </p>
      )}
    </div>
  );
}
