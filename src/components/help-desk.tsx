"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Ticket = { id: string; subject: string; status: string; orderId: string | null; messages: { from: string; body: string; at: string }[] };

async function post(method: string, payload: unknown) {
  const r = await fetch("/api/support", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, message: (j.message as string) ?? "" };
}

/** Ask dabba support for help (optionally about an order) and read the replies. */
export function HelpDesk({ tickets, orderId }: { tickets: Ticket[]; orderId?: string }) {
  const router = useRouter();
  const [f, setF] = useState({ subject: orderId ? `Order ${orderId}` : "", body: "" });
  const [reply, setReply] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  return (
    <div className="space-y-6">
      <form
        className="sticker space-y-2 bg-white p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await post("POST", { ...f, ...(orderId ? { order_id: orderId } : {}) });
          setMsg(r.ok ? "Sent. Support will reply here." : r.message);
          if (r.ok) {
            setF({ subject: "", body: "" });
            router.refresh();
          }
        }}
      >
        <label className="block text-sm font-bold">
          What&apos;s it about?
          <input className="input mt-1 w-full" required maxLength={120} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} />
        </label>
        <label className="block text-sm font-bold">
          Tell us what happened
          <textarea className="input mt-1 w-full" required rows={4} maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        </label>
        <button className="btn btn-primary">Send to support</button>
        {msg && (
          <p role="status" className="text-sm font-bold">
            {msg}
          </p>
        )}
      </form>
      {tickets.map((t) => (
        <section key={t.id} className="sticker bg-white p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-bold">{t.subject}</h2>
            <span className={`chip text-[11px] ${t.status === "answered" ? "bg-mint" : t.status === "closed" ? "bg-steel" : "bg-haldi"}`}>{t.status}</span>
          </div>
          <ol className="mt-3 space-y-2 text-sm">
            {t.messages.map((m, i) => (
              <li key={i} className={`rounded-xl px-3 py-2 ${m.from === "staff" ? "bg-sky/40" : "bg-paper-2"}`}>
                <b>{m.from === "staff" ? "dabba support" : "You"}</b> <span className="text-xs text-muted">{new Date(m.at).toLocaleString("en-IN")}</span>
                <p className="whitespace-pre-wrap">{m.body}</p>
              </li>
            ))}
          </ol>
          {t.status !== "closed" && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await post("PUT", { ticket_id: t.id, body: reply[t.id] ?? "" });
                if (r.ok) {
                  setReply({ ...reply, [t.id]: "" });
                  router.refresh();
                } else setMsg(r.message);
              }}
            >
              <label className="sr-only" htmlFor={`r-${t.id}`}>
                Add a message
              </label>
              <input id={`r-${t.id}`} className="input flex-1" value={reply[t.id] ?? ""} onChange={(e) => setReply({ ...reply, [t.id]: e.target.value })} placeholder="Add a message" maxLength={2000} />
              <button className="btn btn-ghost">Send</button>
            </form>
          )}
        </section>
      ))}
    </div>
  );
}
