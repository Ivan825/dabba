"use client";
import { useState } from "react";
import type { ApprovalStatus } from "@/lib/commerce/approvals";

/** Approve / Decline for an assistant's order. Above ₹2,000 approving takes a second tap. */
export function ApprovalButtons({ id, total, asksTwice, status: initial, assistant }: { id: string; total: number; asksTwice: boolean; status: ApprovalStatus; assistant: string }) {
  const [status, setStatus] = useState<ApprovalStatus>(initial);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(decision: "approve" | "decline") {
    if (decision === "approve" && asksTwice && !armed) return setArmed(true);
    setBusy(true);
    setError("");
    const r = await fetch(`/api/approvals/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ decision, ...(decision === "approve" && asksTwice ? { second: true } : {}) }),
    });
    const j = await r.json();
    setBusy(false);
    if (r.ok) setStatus(j.status);
    else setError(j.message ?? "Something went wrong.");
  }

  if (status !== "waiting") {
    const text = {
      approved: `Approved. Tell ${assistant} to go ahead; it can place the order now.`,
      placed: "This order has been placed.",
      declined: `Declined. ${assistant} can't place this order.`,
      expired: "This preview has expired. Ask the assistant to preview it again.",
    }[status];
    return <p className={`mt-5 rounded-xl border-2 border-ink px-4 py-3 font-bold ${status === "approved" || status === "placed" ? "bg-lime" : "bg-steel/40"}`}>{text}</p>;
  }
  return (
    <div className="mt-5">
      <div className="flex gap-3">
        <button className="btn btn-primary flex-1" disabled={busy} onClick={() => decide("approve")}>
          {armed ? `Tap again to approve ₹${total.toLocaleString("en-IN")}` : `Approve ₹${total.toLocaleString("en-IN")}`}
        </button>
        <button className="btn btn-ghost" disabled={busy} onClick={() => decide("decline")}>
          Decline
        </button>
      </div>
      {asksTwice && <p className="mt-2 text-xs font-semibold text-ink-2">Above ₹2,000 you approve twice.</p>}
      {error && <p className="mt-2 text-sm font-semibold text-chilli">{error}</p>}
    </div>
  );
}
