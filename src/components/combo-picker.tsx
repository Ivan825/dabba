"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Combo } from "@/lib/commerce/combos";

/** "Food for N under ₹X": three safe combos to pick from; adding one goes through the cart checks. */
export function ComboPicker() {
  const router = useRouter();
  const [people, setPeople] = useState(2);
  const [budget, setBudget] = useState(600);
  const [combos, setCombos] = useState<Combo[] | null>(null);
  const [msg, setMsg] = useState("");

  async function find(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const r = await fetch(`/api/combos?people=${people}&budget=${budget}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.message ?? "Couldn't make combos.");
    setCombos(j.combos);
    if (!j.combos.length) setMsg("Nothing fits that budget for that many people. Try a little more.");
  }
  async function take(c: Combo) {
    for (const [k, i] of c.items.entries()) {
      const r = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dish_id: i.dish_id, quantity: i.quantity, ...(k === 0 ? { replace_cart: true } : {}) }) });
      if (!r.ok) {
        const j = await r.json().catch(() => ({}));
        return setMsg(j.message ?? "Couldn't add that combo.");
      }
    }
    router.push("/checkout");
  }

  return (
    <div className="space-y-3">
      <form onSubmit={find} className="flex flex-wrap items-end gap-2 text-sm">
        <label className="font-bold">
          People
          <input type="number" min={1} max={20} value={people} onChange={(e) => setPeople(Number(e.target.value))} className="input mt-1 w-20" />
        </label>
        <label className="font-bold">
          Budget ₹
          <input type="number" min={50} max={50000} step={50} value={budget} onChange={(e) => setBudget(Number(e.target.value))} className="input mt-1 w-28" />
        </label>
        <button className="btn btn-primary">Make me a combo</button>
      </form>
      {combos?.map((c) => (
        <div key={c.restaurant_id} className="rounded-xl border-2 border-ink/15 p-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <b>{c.restaurant}</b>
            <span className="font-mono">
              ₹{c.total} · ★ {c.avg_rating} · ~{c.eta_minutes} min
            </span>
          </div>
          <p className="mt-1">{c.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
          <button type="button" className="btn btn-primary btn-sm mt-2" onClick={() => take(c)}>
            Put this in my dabba
          </button>
        </div>
      ))}
      {msg && (
        <p role="status" className="text-sm font-bold">
          {msg}
        </p>
      )}
    </div>
  );
}
