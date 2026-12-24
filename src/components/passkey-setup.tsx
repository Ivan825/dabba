"use client";
import { startRegistration } from "@simplewebauthn/browser";
import { useState } from "react";

/** Add a passkey: then approving an order above ₹2,000 on dabba also takes a passkey tap. */
export function PasskeySetup({ has }: { has: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">(has ? "done" : "idle");
  const [message, setMessage] = useState("");

  async function add() {
    setState("busy");
    setMessage("");
    try {
      const o = await fetch("/api/passkeys/options", { method: "POST" });
      if (!o.ok) throw new Error("Couldn't start adding a passkey.");
      const response = await startRegistration({ optionsJSON: await o.json() });
      const r = await fetch("/api/passkeys", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(response) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.message ?? "That passkey couldn't be added.");
      setState("done");
    } catch (e) {
      setState("error");
      setMessage(e instanceof Error && e.name !== "NotAllowedError" ? e.message : "No passkey was added.");
    }
  }

  return (
    <div>
      <p className="text-sm text-ink-2">With a passkey, approving an order above ₹2,000 that an assistant asked for also takes your fingerprint, face or device PIN, so a signed-in browser alone can&apos;t approve it.</p>
      {state === "done" ? (
        <p className="mt-3 font-bold">✓ Passkey added. Big orders will ask for it.</p>
      ) : (
        <button type="button" onClick={add} disabled={state === "busy"} className="btn btn-primary mt-3">
          {state === "busy" ? "Waiting for your passkey…" : "Add a passkey"}
        </button>
      )}
      {message && (
        <p role="alert" className="mt-2 text-sm font-bold text-chilli">
          {message}
        </p>
      )}
    </div>
  );
}
