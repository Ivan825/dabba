"use client";
import { useState } from "react";

/** Split the bill: pick how many share it; each share is rounded up so the total is covered. */
export function BillSplit({ total }: { total: number }) {
  const [n, setN] = useState(2);
  const share = Math.ceil(total / n);
  return (
    <div className="sticker mt-4 flex flex-wrap items-center gap-3 bg-white p-4 text-sm">
      <label htmlFor="split" className="font-bold">
        Split ₹{total.toLocaleString("en-IN")} between
      </label>
      <input id="split" type="number" min={2} max={20} value={n} onChange={(e) => setN(Math.min(20, Math.max(2, Number(e.target.value) || 2)))} className="input w-20" />
      <span>
        people: <b className="font-mono">₹{share.toLocaleString("en-IN")}</b> each
        {share * n !== total && <span className="text-muted"> (₹{(share * n - total).toLocaleString("en-IN")} over, from rounding up)</span>}
      </span>
    </div>
  );
}
