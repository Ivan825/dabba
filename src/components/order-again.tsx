"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Result = { added: string[]; skipped: { name: string; reason: string }[] };

/** "Order again": refills the cart through the usual checks, then goes to checkout. Places nothing. */
export function OrderAgain({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy: boolean; result?: Result; error?: string }>({ busy: false });

  async function go() {
    setState({ busy: true });
    const r = await fetch(`/api/orders/${orderId}/reorder`, { method: "POST" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok) return setState({ busy: false, error: j.message ?? "Couldn't refill the cart." });
    if (!j.skipped.length) return router.push("/checkout");
    setState({ busy: false, result: j });
  }

  if (state.result) {
    const { added, skipped } = state.result;
    return (
      <div className="mt-2 rounded-xl border-2 border-ink bg-haldi/30 px-4 py-3 text-sm" role="status">
        {added.length ? <p>In your cart: {added.join(", ")}.</p> : <p>Nothing from this order can go in the cart today.</p>}
        <ul className="mt-1 list-disc pl-5 text-ink-2">
          {skipped.map((s) => (
            <li key={s.name}>
              Left out <b>{s.name}</b>: {s.reason}
            </li>
          ))}
        </ul>
        {added.length > 0 && (
          <Link href="/checkout" className="btn btn-primary btn-sm mt-2">
            Review at checkout →
          </Link>
        )}
      </div>
    );
  }
  return (
    <>
      <button onClick={go} disabled={state.busy} className="btn btn-ghost btn-sm">
        {state.busy ? "Refilling…" : "Order again"}
      </button>
      {state.error && <p className="mt-1 text-sm font-semibold text-chilli">{state.error}</p>}
    </>
  );
}
