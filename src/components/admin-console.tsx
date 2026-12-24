"use client";
import { useState } from "react";

type Ticket = { id: string; subject: string; status: string; orderId: string | null; customer: string; messages: { from: string; body: string; at: string }[]; updatedAt: string };
type Entry = { seq: number; at: string; actorRole: string; action: string; target: string | null; detail: Record<string, unknown> };

/** Staff console: the support queue (reply, close, cancel the order) and the audit log. */
export function AdminConsole({ initial }: { initial: Ticket[] }) {
  const [status, setStatus] = useState<"open" | "answered" | "closed">("open");
  const [tickets, setTickets] = useState(initial);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [audit, setAudit] = useState<{ chain: { ok: boolean; entries: number; broken_at?: number }; entries: Entry[] } | null>(null);

  async function load(s: typeof status) {
    setStatus(s);
    const r = await fetch(`/api/admin/tickets?status=${s}`);
    if (r.ok) setTickets((await r.json()).tickets);
  }
  async function act(ticket_id: string, action: string, extra: Record<string, unknown> = {}) {
    const r = await fetch("/api/admin/tickets", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticket_id, action, ...extra }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (action === "cancel_order" ? `Order ${j.status === "CANCELLED" ? "cancelled" : "checked"}.` : "Done.") : (j.message ?? "That didn't work."));
    if (r.ok) {
      setDraft({ ...draft, [ticket_id]: "" });
      void load(status);
    }
  }
  async function loadAudit() {
    const r = await fetch("/api/admin/audit");
    if (r.ok) setAudit(await r.json());
  }

  return (
    <div className="space-y-8">
      <section>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Ticket status">
          {(["open", "answered", "closed"] as const).map((s) => (
            <button key={s} type="button" role="tab" aria-selected={status === s} className={`btn btn-sm ${status === s ? "btn-primary" : "btn-ghost"}`} onClick={() => load(s)}>
              {s}
            </button>
          ))}
        </div>
        {msg && (
          <p role="status" className="mt-2 text-sm font-bold">
            {msg}
          </p>
        )}
        {tickets.length === 0 && <p className="mt-4 text-sm text-muted">Nothing here.</p>}
        <ul className="mt-4 space-y-4">
          {tickets.map((t) => (
            <li key={t.id} className="sticker bg-white p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b>{t.subject}</b>
                <span className="font-mono text-xs text-muted">
                  {t.id} · {t.customer}
                  {t.orderId ? ` · ${t.orderId}` : ""}
                </span>
              </div>
              <ol className="mt-2 space-y-1 text-sm">
                {t.messages.map((m, i) => (
                  <li key={i} className={`rounded-lg px-2 py-1 ${m.from === "staff" ? "bg-sky/40" : "bg-paper-2"}`}>
                    <b>{m.from === "staff" ? "Support" : t.customer}:</b> <span className="whitespace-pre-wrap">{m.body}</span>
                  </li>
                ))}
              </ol>
              {t.status !== "closed" && (
                <div className="mt-3 space-y-2">
                  <label className="sr-only" htmlFor={`d-${t.id}`}>
                    Reply
                  </label>
                  <textarea id={`d-${t.id}`} className="input w-full" rows={2} value={draft[t.id] ?? ""} onChange={(e) => setDraft({ ...draft, [t.id]: e.target.value })} placeholder="Reply to the customer" />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => act(t.id, "reply", { body: draft[t.id] ?? "" })}>
                      Reply
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(t.id, "reply", { body: draft[t.id] ?? "", close: true })}>
                      Reply and close
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(t.id, "close")}>
                      Close
                    </button>
                    {t.orderId && (
                      <button type="button" className="btn btn-hot btn-sm" onClick={() => act(t.id, "cancel_order", { body: draft[t.id] ?? "" })}>
                        Cancel the order
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="display text-2xl font-extrabold">Audit log</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={loadAudit}>
            {audit ? "Refresh" : "Show and verify"}
          </button>
        </div>
        {audit && (
          <>
            <p role="status" className={`mt-2 rounded-lg px-3 py-2 text-sm font-bold ${audit.chain.ok ? "bg-mint" : "bg-chilli text-white"}`}>
              {audit.chain.ok ? `Hash chain intact: ${audit.chain.entries} entries checked.` : `Chain broken at entry ${audit.chain.broken_at}.`}
            </p>
            <div className="mt-3 overflow-x-auto" tabIndex={0} aria-label="Audit log entries">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-ink">
                    <th className="py-1 pr-2">#</th>
                    <th className="pr-2">When</th>
                    <th className="pr-2">Who</th>
                    <th className="pr-2">Action</th>
                    <th className="pr-2">Target</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.entries.map((e) => (
                    <tr key={e.seq} className="border-b border-ink/10 align-top">
                      <td className="py-1 pr-2 font-mono">{e.seq}</td>
                      <td className="pr-2">{new Date(e.at).toLocaleString("en-IN")}</td>
                      <td className="pr-2">{e.actorRole}</td>
                      <td className="pr-2 font-mono">{e.action}</td>
                      <td className="pr-2 font-mono">{e.target}</td>
                      <td className="font-mono">{JSON.stringify(e.detail)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
