"use client";

import { useEffect, useMemo, useState } from "react";
import { CLIENTS, ONE_CLICK, type Group } from "@/lib/connect-clients";
import { Snippet } from "./copy-button";

const GROUPS: { id: Group | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "chat", label: "Chat apps" },
  { id: "code", label: "Coding agents & editors" },
  { id: "build", label: "Build your own" },
];

/** Pick your assistant: a one-click link, a command, a config, or the steps, with your token filled in if you use one. */
export function ConnectPicker({ url, signedIn }: { url: string; signedIn: boolean }) {
  const [mode, setMode] = useState<"signin" | "token">("signin");
  const [token, setToken] = useState("");
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<Group | "all">("all");
  const [picked, setPicked] = useState("claude");

  // A token created further down the page fills in here automatically.
  useEffect(() => {
    const on = (e: Event) => {
      setToken((e as CustomEvent<string>).detail);
      setMode("token");
    };
    window.addEventListener("dabba:token", on);
    return () => window.removeEventListener("dabba:token", on);
  }, []);

  const tok = mode === "token" && token.trim() ? token.trim() : undefined;
  const shown = useMemo(() => CLIENTS.filter((c) => (group === "all" || c.group === group) && c.name.toLowerCase().includes(q.trim().toLowerCase())), [q, group]);
  const client = CLIENTS.find((c) => c.id === picked)!;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="How your assistant signs in">
        <button role="radio" aria-checked={mode === "signin"} onClick={() => setMode("signin")} className={`chip max-w-full whitespace-normal px-3 py-1.5 text-left text-sm ${mode === "signin" ? "bg-ink text-paper" : "bg-white"}`}>
          Sign in with dabba (recommended)
        </button>
        <button role="radio" aria-checked={mode === "token"} onClick={() => setMode("token")} className={`chip max-w-full whitespace-normal px-3 py-1.5 text-left text-sm ${mode === "token" ? "bg-ink text-paper" : "bg-white"}`}>
          Use a token
        </button>
        {mode === "token" && (
          <input
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={signedIn ? "twg_… (create one below; it fills in here)" : "twg_…"}
            className="input h-9 w-full max-w-sm font-mono text-xs"
            aria-label="Your dabba token"
          />
        )}
        <span className="text-xs text-muted">
          {mode === "signin" ? "Your assistant opens dabba, you sign in and approve once. Nothing to copy." : "The token goes into every snippet below and nowhere else."}
        </span>
      </div>

      <div>
        <p className="text-sm font-bold">One click</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {ONE_CLICK.filter((c) => !tok || c.token).map((c) => (
            <a key={c.id} href={c.link!(url, tok)} className="btn btn-primary btn-sm">
              Add to {c.name.replace(/ \(.*\)$/, "")}
            </a>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[minmax(0,18rem)_1fr]">
        <div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${CLIENTS.length} assistants…`} className="input w-full text-sm" aria-label="Search assistants" />
          <div className="mt-2 flex flex-wrap gap-1">
            {GROUPS.map((g) => (
              <button key={g.id} onClick={() => setGroup(g.id)} className={`chip px-2 py-0.5 text-[11px] ${group === g.id ? "bg-haldi" : "bg-white"}`}>
                {g.label}
              </button>
            ))}
          </div>
          <ul className="mt-3 max-h-[26rem] space-y-1 overflow-y-auto pr-1" aria-label="Assistants">
            {shown.map((c) => (
              <li key={c.id}>
                <button
                  aria-pressed={c.id === picked}
                  onClick={() => setPicked(c.id)}
                  className={`w-full rounded-lg border-2 px-3 py-1.5 text-left text-sm font-semibold ${c.id === picked ? "border-ink bg-lime" : "border-transparent hover:border-ink/30"}`}
                >
                  {c.name}
                  {c.link && <span className="ml-1 text-[10px] font-bold uppercase text-muted">· one click</span>}
                </button>
              </li>
            ))}
            {!shown.length && <li className="px-3 text-sm text-muted">Not listed? Use &quot;Many at once&quot; or &quot;Clients that only run local servers&quot;.</li>}
          </ul>
        </div>

        <div className="sticker bg-white p-5">
          <h3 className="display text-2xl font-extrabold">{client.name}</h3>
          {tok && !client.token && <p className="mt-1 text-xs font-semibold text-chilli">This one signs in with dabba; it doesn&apos;t take a token.</p>}
          {client.link && (
            <a href={client.link(url, client.token ? tok : undefined)} className="btn btn-primary mt-3">
              Add to {client.name.replace(/ \(.*\)$/, "")} in one click
            </a>
          )}
          {client.steps && (
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-ink-2">
              {client.steps.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          )}
          <div className="mt-3 space-y-3">
            {client.snippets?.(url, client.token ? tok : undefined).map((s) => (
              <Snippet key={s.title} title={s.title} code={s.code} />
            ))}
          </div>
          {client.note && <p className="mt-3 text-xs text-muted">{client.note}</p>}
          <p className="mt-4 rounded-lg bg-paper-2 px-3 py-2 text-sm">
            Then ask it: <b>&ldquo;Order something veg under ₹300 on dabba.&rdquo;</b>
          </p>
        </div>
      </div>
    </div>
  );
}

/** Watches for the first tool call after the page opened, and says so when it lands. */
export function FirstCallWatcher() {
  const [since] = useState(() => Date.now());
  const [hit, setHit] = useState<{ via: string; tool: string; ok: boolean } | null>(null);
  useEffect(() => {
    if (hit) return;
    const started = Date.now();
    const id = setInterval(async () => {
      if (Date.now() - started > 15 * 60_000) return clearInterval(id);
      const r = await fetch("/api/activity/latest", { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? await r.json() : null;
      if (j?.last && new Date(j.last.at).getTime() > since) setHit(j.last);
    }, 3000);
    return () => clearInterval(id);
  }, [since, hit]);
  return (
    <div className={`sticker px-4 py-3 text-sm ${hit ? "bg-lime" : "bg-paper-2"}`} role="status" aria-live="polite">
      {hit ? (
        <>
          <b>Connected.</b> {hit.via} just called <code className="font-mono">{hit.tool}</code>
          {hit.ok ? "." : " (it was refused, which is the rules working)."} Its calls show up below.
        </>
      ) : (
        <>
          <span className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-chilli align-middle" />
          Waiting for your assistant&apos;s first call… Set it up, then ask it for food.
        </>
      )}
    </div>
  );
}
