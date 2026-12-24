"use client";
import { useEffect, useState, useSyncExternalStore } from "react";

const KEY = "dabba:watch";
const MAX = 5;
type Watch = { dish_id: string; name: string; restaurant_id: string };

function load(): Watch[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}
// The watch list lives in this browser; read it without a hydration mismatch (the server sees none).
const subscribe = (cb: () => void) => {
  window.addEventListener("storage", cb);
  window.addEventListener(KEY, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(KEY, cb);
  };
};
const save = (list: Watch[]) => {
  localStorage.setItem(KEY, JSON.stringify(list));
  window.dispatchEvent(new Event(KEY));
};

/**
 * "Tell me when it's back" for dishes the kitchen has marked sold out. Kept in this browser (at
 * most five); while a dabba tab is open it checks every minute and says so when one returns. It
 * only tells: nothing is added to the cart or ordered.
 */
export function BackInStock({ restaurantId, soldOut }: { restaurantId: string; soldOut: { dish_id: string; name: string }[] }) {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY) ?? "[]", () => "[]");
  const watching: Watch[] = (() => {
    try {
      return JSON.parse(raw);
    } catch {
      return [];
    }
  })();
  const [back, setBack] = useState<string[]>([]);

  useEffect(() => {
    const mine = watching.filter((w) => w.restaurant_id === restaurantId);
    if (!mine.length) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/restaurants/${restaurantId}/menu`);
      if (!r.ok) return;
      const menu = (await r.json()) as { sold_out_dishes?: { dish_id: string }[] };
      const still = new Set((menu.sold_out_dishes ?? []).map((d) => d.dish_id));
      const returned = mine.filter((w) => !still.has(w.dish_id));
      if (!returned.length) return;
      setBack((b) => [...b, ...returned.map((w) => w.name)]);
      save(load().filter((w) => !returned.some((x) => x.dish_id === w.dish_id)));
      if ("Notification" in window && Notification.permission === "granted") for (const w of returned) new Notification("Back on the menu", { body: `${w.name} is available again.`, icon: "/favicon.svg" });
    }, 60_000);
    return () => clearInterval(t);
  }, [raw, restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps -- `raw` is the watch list

  function watch(d: { dish_id: string; name: string }) {
    const list = load();
    if (list.some((w) => w.dish_id === d.dish_id) || list.length >= MAX) return;
    save([...list, { ...d, restaurant_id: restaurantId }]);
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
  }

  if (!soldOut.length && !back.length) return null;
  return (
    <div className="sticker mt-4 bg-steel/60 p-3 text-sm">
      {back.length > 0 && (
        <p role="status" className="mb-2 font-bold">
          Back on the menu: {back.join(", ")}.
        </p>
      )}
      {soldOut.length > 0 && (
        <>
          <p className="font-semibold">Sold out today</p>
          <ul className="mt-1 space-y-1">
            {soldOut.map((d) => {
              const on = watching.some((w) => w.dish_id === d.dish_id);
              return (
                <li key={d.dish_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-ink-2 line-through">{d.name}</span>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={on || watching.length >= MAX} onClick={() => watch(d)}>
                    {on ? "We'll tell you ✓" : watching.length >= MAX ? "5 already watched" : "Tell me when it's back"}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-muted">While dabba is open in a tab. It only tells you: nothing is added or ordered.</p>
        </>
      )}
    </div>
  );
}
