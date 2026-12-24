"use client";
import { useCallback, useEffect, useState } from "react";
import { GenieMascot } from "./genie-mascot";
import { Spice, VegMark } from "./genie/pieces";

type View = {
  id: string;
  open: boolean;
  host: string;
  restaurant: { name: string; cuisine: string; rating: number };
  rules_note: string;
  dishes: { dish_id: string; name: string; price: number; veg_type: string; spice_level: number; allergens: string[] }[];
  guests: { name: string; items: { name: string; quantity: number; price: number }[]; total: number; done?: boolean }[];
  everyone_done?: boolean;
  total: number;
};
const DIETS = ["nonveg", "eggetarian", "veg", "jain"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "shellfish"];

export function GroupRoom({ id, initial, isHost }: { id: string; initial: View; isHost: boolean }) {
  const [v, setV] = useState<View>(initial);
  const [name, setName] = useState("");
  const [diet, setDiet] = useState("nonveg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [joined, setJoined] = useState(isHost);

  const refresh = useCallback(async () => {
    const q = new URLSearchParams({ diet });
    allergens.forEach((a) => q.append("allergens", a));
    const r = await fetch(`/api/groups/${id}?${q}`);
    if (r.ok) setV(await r.json());
  }, [id, diet, allergens]);

  useEffect(() => {
    const t = setInterval(refresh, 4000);
    return () => clearInterval(t);
  }, [refresh]);

  async function add(dish_id: string) {
    setMsg("");
    const r = await fetch(`/api/groups/${id}/items`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ guest_name: isHost ? v.host : name, dish_id, diet, allergens }),
    });
    const j = await r.json();
    if (r.ok) setV(j);
    else setMsg(j.message);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="sticker bg-haldi p-5">
          <p className="chip bg-white">group order · hosted by {v.host}</p>
          <h1 className="display mt-2 text-4xl font-extrabold">{v.restaurant.name}</h1>
          <p className="mt-1 text-sm font-semibold">{v.rules_note}</p>
        </div>
        {!v.open && <p className="sticker mt-4 bg-steel p-3 font-semibold">This group order is closed.</p>}
        {!joined && v.open ? (
          <form
            className="sticker mt-5 space-y-4 bg-white p-5"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) {
                setJoined(true);
                void refresh();
              }
            }}
          >
            <h2 className="display text-2xl font-extrabold">Who&apos;s joining?</h2>
            <input className="input" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required />
            <div className="flex flex-wrap gap-2">
              {DIETS.map((d) => (
                <button type="button" key={d} onClick={() => setDiet(d)} className={`chip px-3 py-1 ${diet === d ? "bg-lime" : ""}`}>
                  {d}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => (
                <button
                  type="button"
                  key={a}
                  onClick={() => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a])}
                  className={`chip px-3 py-1 ${allergens.includes(a) ? "bg-chilli text-white" : ""}`}
                >
                  {allergens.includes(a) ? "✕ " : ""}no {a.replace("_", " ")}
                </button>
              ))}
            </div>
            <button className="btn btn-primary">Show me what I can order →</button>
          </form>
        ) : (
          <ul className="mt-5 space-y-2">
            {v.dishes.map((d) => (
              <li key={d.dish_id} className="sticker flex items-center gap-3 bg-white px-4 py-3">
                <VegMark type={d.veg_type} />
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{d.name}</p>
                  <p className="text-xs text-ink-2">
                    <Spice level={d.spice_level} /> {d.allergens.length ? `· contains ${d.allergens.join(", ").replaceAll("_", " ")}` : ""}
                  </p>
                </div>
                <b className="font-mono">₹{d.price}</b>
                {v.open && (
                  <button className="btn btn-sm btn-haldi" onClick={() => add(d.dish_id)}>
                    + Add
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {msg && <p className="sticker mt-3 bg-chilli/10 p-3 text-sm font-semibold text-chilli">{msg}</p>}
      </div>
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div className="sticker bg-white p-4">
          <p className="display text-xl font-extrabold">The table</p>
          {v.guests.length === 0 ? (
            <div className="flex flex-col items-center py-4 text-center text-sm text-ink-2">
              <GenieMascot mood="sleepy" size={110} />
              Nobody has picked yet.
            </div>
          ) : (
            <ul className="mt-2 space-y-3">
              {v.guests.map((g) => (
                <li key={g.name}>
                  <p className="font-bold">
                    {g.name} <span className="font-mono text-xs text-ink-2">₹{g.total}</span>
                    {g.done && <span className="chip ml-2 bg-mint text-[11px]">done ✓</span>}
                  </p>
                  <p className="text-xs text-ink-2">{g.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 border-t-2 border-dashed border-ink/30 pt-2 text-right display text-2xl font-extrabold">₹{v.total}</p>
          {v.everyone_done && (
            <p role="status" className="mt-2 rounded-lg bg-mint px-2 py-1 text-center text-sm font-bold">
              Everyone&apos;s done picking.
            </p>
          )}
        </div>
        {!isHost && name.trim() && v.guests.some((g) => g.name === name.trim()) && (
          <button
            type="button"
            className="btn btn-ghost w-full"
            onClick={async () => {
              const mine = v.guests.find((g) => g.name === name.trim());
              await fetch(`/api/groups/${v.id}/done`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guest_name: name.trim(), done: !mine?.done }) });
              void refresh();
            }}
          >
            {v.guests.find((g) => g.name === name.trim())?.done ? "Not done yet, I'll pick more" : "I'm done picking ✓"}
          </button>
        )}
        {isHost ? (
          <a href="/checkout" className="btn btn-primary w-full">
            Review & place the order →
          </a>
        ) : (
          <p className="text-center text-xs text-ink-2">{v.host} previews and confirms the order. Nothing is placed without their yes.</p>
        )}
      </aside>
    </div>
  );
}
