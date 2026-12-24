"use client";
import { useEffect, useState } from "react";

type Delivery = { order_id: string; status: string; pickup: string; drop_area: string; items: number; minutes_to_delivery: number; progress: number; taken_by_you: boolean; taken: boolean };

/** The rider's screen: open deliveries in the city, take one, hand it over with the customer's code. */
export function RiderBoard({ initial }: { initial: Delivery[] }) {
  const [list, setList] = useState(initial);
  const [pin, setPin] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  async function refresh() {
    const r = await fetch("/api/rider");
    if (r.ok) setList((await r.json()).deliveries);
  }
  useEffect(() => {
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, []);
  async function act(order_id: string, action: "take" | "hand_over") {
    const r = await fetch("/api/rider", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ order_id, action, pin: pin[order_id] ?? "" }) });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (action === "take" ? "It's yours. Head to the kitchen." : "Handed over. Thank you!") : (j.message ?? "That didn't work."));
    void refresh();
  }
  if (!list.length) return <p className="text-sm text-muted">No deliveries in your city right now. This refreshes by itself.</p>;
  return (
    <div className="space-y-3">
      {msg && (
        <p role="status" className="text-sm font-bold">
          {msg}
        </p>
      )}
      {list.map((d) => (
        <div key={d.order_id} className={`sticker p-4 ${d.taken_by_you ? "bg-haldi/40" : "bg-white"}`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <b>
              {d.pickup} → {d.drop_area}
            </b>
            <span className="font-mono text-xs">
              {d.order_id} · {d.items} item{d.items > 1 ? "s" : ""} · {d.minutes_to_delivery} min
            </span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-label="Trip progress" aria-valuenow={d.progress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full bg-lime" style={{ width: `${Math.min(100, Math.max(0, d.progress))}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">{d.status === "OUT_FOR_DELIVERY" ? "On the road" : d.status === "DELIVERED" ? "At the door" : "Being cooked: pick up soon"}</p>
          {!d.taken ? (
            <button type="button" className="btn btn-primary btn-sm mt-2" onClick={() => act(d.order_id, "take")}>
              Take this delivery
            </button>
          ) : (
            <form
              className="mt-2 flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void act(d.order_id, "hand_over");
              }}
            >
              <label htmlFor={`pin-${d.order_id}`} className="text-sm font-bold">
                Customer&apos;s code
              </label>
              <input id={`pin-${d.order_id}`} className="input w-24 font-mono" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required value={pin[d.order_id] ?? ""} onChange={(e) => setPin({ ...pin, [d.order_id]: e.target.value })} />
              <button className="btn btn-primary btn-sm">Hand over</button>
            </form>
          )}
        </div>
      ))}
    </div>
  );
}
