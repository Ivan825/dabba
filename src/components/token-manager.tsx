"use client";
import { useState } from "react";
import { CopyButton } from "./copy-button";

type Limits = { maxOrderTotal?: number; dailySpend?: number; hours?: [number, number]; cuisines?: string[]; approveOnWeb?: boolean };
type Token = { id: string; label: string; prefix: string; createdAt: string; lastUsedAt: string | null; limits?: Limits };
const CUISINES = ["North Indian", "South Indian", "Biryani", "Chinese", "Street Food", "Healthy", "Seafood", "Desserts"];

function LimitsEditor({ token, onSaved }: { token: Token; onSaved: () => void }) {
  const l = token.limits ?? {};
  const [max, setMax] = useState(l.maxOrderTotal?.toString() ?? "");
  const [daily, setDaily] = useState(l.dailySpend?.toString() ?? "");
  const [from, setFrom] = useState(l.hours?.[0]?.toString() ?? "");
  const [to, setTo] = useState(l.hours?.[1]?.toString() ?? "");
  const [cuisines, setCuisines] = useState<string[]>(l.cuisines ?? []);
  const [approve, setApprove] = useState(!!l.approveOnWeb);
  const [msg, setMsg] = useState("");
  return (
    <form
      className="mt-2 grid gap-2 rounded-xl border-2 border-dashed border-ink/30 bg-paper p-3 text-xs sm:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const limits: Limits = {
          ...(max ? { maxOrderTotal: Number(max) } : {}),
          ...(daily ? { dailySpend: Number(daily) } : {}),
          ...(from && to ? { hours: [Number(from), Number(to)] as [number, number] } : {}),
          ...(cuisines.length ? { cuisines } : {}),
          ...(approve ? { approveOnWeb: true } : {}),
        };
        const r = await fetch(`/api/tokens/${token.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ limits }) });
        setMsg(r.ok ? "Saved. Enforced by the server on every call with this token." : (await r.json()).message);
        onSaved();
      }}
    >
      <label>Max per order ₹<input className="input mt-1 py-1 text-xs" type="number" value={max} onChange={(e) => setMax(e.target.value)} placeholder="any" /></label>
      <label>Max per 24 h ₹<input className="input mt-1 py-1 text-xs" type="number" value={daily} onChange={(e) => setDaily(e.target.value)} placeholder="any" /></label>
      <label>From hour (IST)<input className="input mt-1 py-1 text-xs" type="number" min={0} max={24} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="0" /></label>
      <label>To hour (IST)<input className="input mt-1 py-1 text-xs" type="number" min={0} max={24} value={to} onChange={(e) => setTo(e.target.value)} placeholder="24" /></label>
      <div className="flex flex-wrap gap-1 sm:col-span-4">
        {CUISINES.map((c) => (
          <button type="button" key={c} onClick={() => setCuisines(cuisines.includes(c) ? cuisines.filter((x) => x !== c) : [...cuisines, c])} className={`chip text-[11px] ${cuisines.includes(c) ? "bg-lime" : ""}`}>
            {c}
          </button>
        ))}
        <span className="self-center text-muted">{cuisines.length ? "only these cuisines" : "any cuisine"}</span>
      </div>
      <label className="flex items-start gap-2 font-semibold sm:col-span-4">
        <input type="checkbox" className="mt-0.5" checked={approve} onChange={(e) => setApprove(e.target.checked)} />
        <span>
          Approve each order on dabba. This assistant&apos;s orders wait until you approve them here (twice above ₹2,000); it gets a link to send you.
        </span>
      </label>
      <div className="flex items-center gap-2 sm:col-span-4">
        <button className="btn btn-sm btn-primary">Save limits</button>
        {msg && <span className="font-semibold">{msg}</span>}
      </div>
    </form>
  );
}

export function TokenManager({ base, initialTokens }: { base: string; initialTokens: Token[] }) {
  const [tokens, setTokens] = useState<Token[]>(initialTokens);
  const [label, setLabel] = useState("Claude Desktop");
  const [fresh, setFresh] = useState<string | null>(null);

  const load = async () => setTokens((await (await fetch("/api/tokens")).json()).tokens ?? []);

  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await fetch("/api/tokens", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label }) });
          const minted = (await r.json()).token as string;
          setFresh(minted);
          // Fill it into the setup snippets above, so the person never pastes it by hand.
          window.dispatchEvent(new CustomEvent("dabba:token", { detail: minted }));
          void load();
        }}
      >
        <input className="input max-w-xs" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Token label" />
        <button className="btn btn-primary">Create token</button>
      </form>
      {fresh && (
        <div className="sticker bg-lime/40 p-4 animate-pop">
          <p className="font-bold">Your new token. Copy it now; it won&apos;t be shown again.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="rounded-lg border-2 border-ink bg-white px-2 py-1 font-mono text-xs break-all">{fresh}</code>
            <CopyButton text={fresh} />
          </div>
          <p className="mt-3 text-xs font-semibold">Claude Code, ready to paste:</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <code className="rounded-lg border-2 border-ink bg-ink px-2 py-1 font-mono text-[11px] text-paper break-all">
              {`claude mcp add --transport http twiggy ${base}/mcp --header "Authorization: Bearer ${fresh}"`}
            </code>
            <CopyButton text={`claude mcp add --transport http twiggy ${base}/mcp --header "Authorization: Bearer ${fresh}"`} />
          </div>
        </div>
      )}
      {tokens.length > 0 && (
        <ul className="divide-y-2 divide-ink/10 sticker bg-white">
          {tokens.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
              <span className="font-bold">{t.label}</span>
              <code className="font-mono text-xs text-ink-2">{t.prefix}…</code>
              <span className="text-xs text-muted">{t.lastUsedAt ? `used ${new Date(t.lastUsedAt).toLocaleString("en-IN")}` : "never used"}</span>
              <details className="w-full order-last">
                <summary className="cursor-pointer text-xs font-bold">
                  🛡 What may this assistant do? {t.limits && Object.keys(t.limits).length ? "(limited)" : "(your rules only)"}
                </summary>
                <LimitsEditor token={t} onSaved={() => void load()} />
              </details>
              <button
                className="ml-auto text-xs font-bold text-chilli underline"
                onClick={async () => {
                  await fetch(`/api/tokens/${t.id}`, { method: "DELETE" });
                  void load();
                }}
              >
                Revoke
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
