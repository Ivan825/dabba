"use client";
import { useState } from "react";
import { CopyButton } from "./copy-button";

type Token = { id: string; label: string; prefix: string; createdAt: string; lastUsedAt: string | null };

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
          setFresh((await r.json()).token);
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
