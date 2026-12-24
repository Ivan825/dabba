"use client";
import { useEffect, useState } from "react";
import { VegMark } from "@/components/genie/pieces";

type Order = { order_id: string; customer: string; status: string; placed_at: string; items: { name: string; quantity: number; for?: string[] }[]; total: number; minutes_to_delivery: number | null };
type Menu = { restaurant: { name: string; city: string; cuisine: string }; dishes: { dish_id: string; name: string; price: number; veg_type: string; allergens: string[]; sold_out: boolean }[] };

const LABEL: Record<string, string> = { PLACED: "New", ACCEPTED: "Accepted", PREPARING: "Cooking", OUT_FOR_DELIVERY: "With rider", DELIVERED: "Delivered", CANCELLED: "Cancelled" };

/** The kitchen's screen: today's orders (refreshing) and sold-out switches. */
export function PartnerBoard({ initial }: { initial: { orders: Order[]; menu: Menu } }) {
  const [data, setData] = useState(initial);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await fetch("/api/partner");
      if (r.ok) setData(await r.json());
    }, 15_000);
    return () => clearInterval(t);
  }, []);
  async function toggle(dish_id: string, sold_out: boolean) {
    const r = await fetch("/api/partner", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dish_id, sold_out }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.message ?? "Couldn't change it.");
    setMsg(sold_out ? `${j.name} is sold out until the end of today.` : `${j.name} is back on the menu.`);
    setData((d) => ({ ...d, menu: { ...d.menu, dishes: d.menu.dishes.map((x) => (x.dish_id === dish_id ? { ...x, sold_out } : x)) } }));
  }
  const live = data.orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <section>
        <h2 className="display text-2xl font-extrabold">Orders now ({live.length})</h2>
        {data.orders.length === 0 && <p className="mt-3 text-sm text-muted">No orders in the last 24 hours.</p>}
        <ul className="mt-3 space-y-3">
          {data.orders.map((o) => (
            <li key={o.order_id} className={`sticker p-4 ${["DELIVERED", "CANCELLED"].includes(o.status) ? "bg-steel/60" : "bg-white"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b className="font-mono">{o.order_id}</b>
                <span className="chip text-[11px]">{LABEL[o.status] ?? o.status}</span>
              </div>
              <p className="text-xs text-muted">
                {o.customer} · {new Date(o.placed_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                {o.minutes_to_delivery ? ` · due in ${o.minutes_to_delivery} min` : ""} · ₹{o.total}
              </p>
              <ul className="mt-2 text-sm">
                {o.items.map((i, k) => (
                  <li key={k}>
                    <b>{i.quantity}×</b> {i.name}
                    {i.for?.length ? <span className="text-xs text-muted"> (for {i.for.join(", ")})</span> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="display text-2xl font-extrabold">Menu</h2>
        <p className="text-xs text-muted">Sold out lasts until the end of today. Customers and every AI assistant stop seeing it at once; carts holding it can&apos;t be placed.</p>
        {msg && (
          <p role="status" className="mt-2 text-sm font-bold">
            {msg}
          </p>
        )}
        <ul className="mt-3 divide-y divide-ink/10 rounded-xl border-2 border-ink/15 bg-white">
          {data.menu.dishes.map((d) => (
            <li key={d.dish_id} className="flex items-center gap-2 px-3 py-2 text-sm">
              <VegMark type={d.veg_type} />
              <span className={`flex-1 ${d.sold_out ? "text-muted line-through" : ""}`}>{d.name}</span>
              <span className="font-mono text-xs">₹{d.price}</span>
              <label className="inline-flex items-center gap-1 text-xs font-bold">
                <input type="checkbox" checked={d.sold_out} onChange={(e) => toggle(d.dish_id, e.target.checked)} /> Sold out
              </label>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
