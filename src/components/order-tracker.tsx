"use client";
import { useEffect, useState } from "react";

export type OrderView = {
  order_id: string;
  status: "PLACED" | "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED" | "CANCELLED";
  restaurant: { restaurant_id: string; name: string };
  items: { dish_id: string; name: string; quantity: number; line_total: number }[];
  total: number;
  deliver_to: string;
  placed_at: string;
  eta_minutes: number;
  minutes_remaining: number | null;
  can_cancel: boolean;
  timeline: { status: string; at: string | null; done: boolean }[];
  simulator_speed?: number;
};

const STATIONS = [
  { s: "PLACED", label: "Placed", sub: "Dabba booked" },
  { s: "ACCEPTED", label: "Accepted", sub: "Kitchen said haan" },
  { s: "PREPARING", label: "Cooking", sub: "Tadka in progress" },
  { s: "OUT_FOR_DELIVERY", label: "On the way", sub: "Rider zooming" },
  { s: "DELIVERED", label: "Delivered", sub: "Dabba at your door" },
];

/**
 * A dabbawala-style code for the lid: city · restaurant · order, like the painted codes
 * Mumbai's dabbawalas use to route tiffins without a single wrong delivery.
 */
export function dabbaCode(o: { order_id: string; restaurant: { restaurant_id: string }; deliver_to?: string }) {
  const city = (o.deliver_to?.split(",").pop()?.trim() ?? "").slice(0, 3).toUpperCase() || "TWG";
  return `${city}·${o.restaurant.restaurant_id}·${o.order_id.slice(4, 7).toUpperCase()}`;
}

/** Live order status over SSE, drawn as a Mumbai local-train line. */
export function OrderTracker({ initial, compact = false }: { initial: OrderView; compact?: boolean }) {
  const [o, setO] = useState<OrderView>(initial);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState("");
  const [rated, setRated] = useState<string | null>(null);

  useEffect(() => {
    if (o.status === "DELIVERED" || o.status === "CANCELLED") return;
    const es = new EventSource(`/api/orders/${initial.order_id}/events`);
    es.addEventListener("order", (e) => setO(JSON.parse((e as MessageEvent).data)));
    es.onerror = () => es.close();
    return () => es.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial.order_id]);

  const cancelled = o.status === "CANCELLED";
  const idx = cancelled ? -1 : STATIONS.findIndex((s) => s.s === o.status);
  const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");

  return (
    <div className={`sticker overflow-hidden ${cancelled ? "bg-steel" : "bg-white"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-[2.5px] border-ink bg-haldi px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="rounded-md border-2 border-ink bg-ink px-2 py-0.5 font-mono text-xs font-bold tracking-widest text-lime">{dabbaCode(o)}</span>
          <span className="font-bold">{o.restaurant.name}</span>
        </div>
        <span className="display text-lg font-extrabold">
          {cancelled ? "Cancelled" : o.status === "DELIVERED" ? "Delivered 🎉" : o.minutes_remaining != null ? `${o.minutes_remaining} min` : ""}
        </span>
      </div>

      {/* local-train line */}
      <div className="relative px-4 pt-6 pb-4">
        <div className="absolute left-8 right-8 top-[2.15rem] h-2 rounded-full border-2 border-ink bg-steel" />
        {!cancelled && (
          <div
            className="absolute left-8 top-[2.15rem] h-2 rounded-full border-2 border-ink bg-chilli transition-all duration-700"
            style={{ width: `calc((100% - 4rem) * ${Math.max(idx, 0) / (STATIONS.length - 1)})` }}
          />
        )}
        <ol className="relative grid grid-cols-5">
          {STATIONS.map((st, i) => {
            const done = !cancelled && i <= idx;
            const here = !cancelled && i === idx;
            const at = o.timeline.find((t) => t.status === st.s)?.at ?? null;
            return (
              <li key={st.s} className="flex flex-col items-center text-center">
                <span
                  className={`grid h-6 w-6 place-items-center rounded-full border-[2.5px] border-ink text-[10px] font-black ${done ? "bg-lime" : "bg-white"} ${here ? "scale-125 animate-train" : ""}`}
                >
                  {here && o.status !== "DELIVERED" ? "🛵" : done ? "✓" : ""}
                </span>
                {!compact && (
                  <>
                    <span className={`mt-2 rounded border-2 border-ink px-1.5 text-[11px] font-black uppercase ${done ? "bg-ink text-haldi" : "bg-paper text-ink-2"}`}>{st.label}</span>
                    <span className="mt-1 hidden text-[11px] text-ink-2 sm:block">{done ? time(at) || st.sub : st.sub}</span>
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-dashed border-ink/30 px-4 py-3 text-sm">
        <span className="text-ink-2">
          {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")} · <b>₹{o.total}</b> → {o.deliver_to}
        </span>
        {o.can_cancel && !cancelled && (
          <button
            className="btn btn-sm btn-ghost"
            disabled={cancelling}
            onClick={async () => {
              setCancelling(true);
              const r = await fetch(`/api/orders/${o.order_id}/cancel`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
              const j = await r.json();
              if (r.ok) setO(j);
              else setError(j.message);
              setCancelling(false);
            }}
          >
            {cancelling ? "Cancelling…" : "Cancel order"}
          </button>
        )}
      </div>
      {o.status === "DELIVERED" && (
        <div className="flex flex-wrap items-center gap-2 border-t-2 border-dashed border-ink/30 px-4 py-3 text-sm">
          {rated ? (
            <span className="font-semibold">Noted. Genie now aims for spice ≤ {rated} 🌶 for you.</span>
          ) : (
            <>
              <span className="font-bold">How was the spice?</span>
              {[
                ["too_hot", "🥵 Too hot"],
                ["just_right", "😋 Just right"],
                ["too_mild", "😐 Too mild"],
              ].map(([v, label]) => (
                <button
                  key={v}
                  className="chip bg-white hover:bg-lime"
                  onClick={async () => {
                    const r = await fetch(`/api/orders/${o.order_id}/rate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ spice: v }) });
                    if (r.ok) setRated(String((await r.json()).spice_comfort));
                  }}
                >
                  {label}
                </button>
              ))}
            </>
          )}
        </div>
      )}
      {error && <p className="px-4 pb-3 text-sm font-semibold text-chilli">{error}</p>}
      {o.simulator_speed && o.simulator_speed > 1 && !cancelled && o.status !== "DELIVERED" && (
        <p className="px-4 pb-3 text-[11px] text-muted">Demo clock runs {o.simulator_speed}× faster than real time.</p>
      )}
    </div>
  );
}
