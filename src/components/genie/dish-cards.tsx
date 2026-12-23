"use client";

import { useState } from "react";
import { useT } from "@/components/i18n";
import type { DishCard } from "@/lib/dish-cards";

/** Up to three dishes from Genie's search, each one tap from the cart (through the same server checks). */
export function DishCards({ cards, onCart }: { cards: DishCard[]; onCart: (cart: unknown) => void }) {
  const t = useT();
  const [state, setState] = useState<Record<string, { busy?: boolean; added?: boolean; error?: string; otherRestaurant?: boolean }>>({});

  async function add(c: DishCard, replace = false) {
    setState((s) => ({ ...s, [c.dishId]: { busy: true } }));
    const r = await fetch("/api/cart", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dish_id: c.dishId, quantity: 1, ...(replace ? { replace_cart: true } : {}) }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (r?.ok) {
      onCart(j);
      setState((s) => ({ ...s, [c.dishId]: { added: true } }));
    } else {
      setState((s) => ({ ...s, [c.dishId]: { error: j.message ?? "Couldn't add it.", otherRestaurant: j.error === "CART_OTHER_RESTAURANT" } }));
    }
  }

  return (
    <div className="mt-2 grid gap-2 sm:grid-cols-3" aria-label="Dishes Genie found">
      {cards.map((c) => {
        const st = state[c.dishId] ?? {};
        return (
          <div key={c.dishId} className="sticker flex flex-col bg-white p-3 text-sm">
            <p translate="no" className="font-bold leading-tight">{c.name}</p>
            <p translate="no" className="text-xs text-ink-2">{c.restaurant}</p>
            <p className="mt-1 font-mono text-xs">
              ₹{c.price.toLocaleString("en-IN")} · ~{c.eta} min{c.rating ? ` · ★${c.rating}` : ""}
            </p>
            {c.why && <p className="mt-1 text-[11px] text-ink-2">{t("whyFits")}: {c.why}</p>}
            <div className="mt-auto pt-2">
              {st.added ? (
                <span className="chip bg-lime text-xs">{t("added")} ✓</span>
              ) : st.otherRestaurant ? (
                <button className="btn btn-ghost btn-sm w-full" onClick={() => add(c, true)}>
                  Start a new cart with this
                </button>
              ) : (
                <button className="btn btn-primary btn-sm w-full" disabled={st.busy} onClick={() => add(c)}>
                  {st.busy ? "…" : t("add")}
                </button>
              )}
              {st.error && !st.otherRestaurant && <p className="mt-1 text-[11px] font-semibold text-chilli">{st.error}</p>}
              {st.otherRestaurant && <p className="mt-1 text-[11px] text-ink-2">Your cart has another restaurant&apos;s food.</p>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
