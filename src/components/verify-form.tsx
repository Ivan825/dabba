"use client";
import { useState } from "react";

type Result = { valid: boolean; type?: string; kid?: string; claims?: Record<string, unknown>; error?: string };

export function VerifyForm() {
  const [token, setToken] = useState("");
  const [res, setRes] = useState<Result | null>(null);
  return (
    <div className="space-y-4">
      <textarea className="input min-h-32 font-mono text-xs" placeholder="eyJhbGciOiJFUzI1NiIs…" value={token} onChange={(e) => setToken(e.target.value)} aria-label="Checkout or receipt token" />
      <button
        className="btn btn-primary"
        onClick={async () => {
          const r = await fetch("/api/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: token.trim() }) });
          setRes(await r.json());
        }}
      >
        Verify
      </button>
      {res && (
        <div className={`sticker p-4 animate-pop ${res.valid ? "bg-lime/40" : "bg-chilli/15"}`}>
          <p className="display text-2xl font-extrabold">{res.valid ? "✅ Genuine, untouched" : "❌ Not valid"}</p>
          {res.valid ? (
            <>
              <p className="mt-1 text-sm">
                {res.type === "dabba-receipt+jwt" ? "A receipt for a placed order" : "A checkout: exactly what the person was shown"}, signed by key <code>{res.kid}</code>.
              </p>
              <pre className="code-block mt-3 max-h-96 overflow-auto" tabIndex={0} role="region" aria-label="Receipt contents">{JSON.stringify(res.claims, null, 2)}</pre>
            </>
          ) : (
            <p className="mt-1 text-sm">{res.error}</p>
          )}
        </div>
      )}
    </div>
  );
}
