"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** Delete the account: type your email to confirm. Demo accounts are refused by the server. */
export function DeleteAccount({ email }: { email: string }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/me", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: typed }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message ?? `Couldn't delete the account (error ${res.status}).`);
      router.replace("/?deleted=1");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Couldn't reach dabba. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <div>
      <p className="text-sm text-ink-2">
        Deletes your profile, household, cart, orders, chats, meal plans and every connected assistant, at once. This can&apos;t be undone.
      </p>
      <label htmlFor="delete-confirm" className="mt-3 block text-sm font-bold">
        Type <span translate="no">{email}</span> to confirm
      </label>
      <input id="delete-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="input mt-1 w-full" />
      <button type="button" onClick={remove} disabled={busy || typed.trim().toLowerCase() !== email.toLowerCase()} className="btn mt-3 border-chilli text-chilli disabled:opacity-50">
        {busy ? "Deleting…" : "Delete my account"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm font-bold text-chilli">
          {error}
        </p>
      )}
    </div>
  );
}
