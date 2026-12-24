"use client";
import { useState } from "react";
import { splitBill } from "@/lib/split";

/** Split the bill: the shares add up to exactly the total (a few people pay ₹1 more). */
export function BillSplit({ total }: { total: number }) {
  const [n, setN] = useState(2);
  const { each, extra } = splitBill(total, n);
  return (
    <div className="sticker mt-4 flex flex-wrap items-center gap-3 bg-white p-4 text-sm">
      <label htmlFor="split" className="font-bold">
        Split ₹{total.toLocaleString("en-IN")} between
      </label>
      <input id="split" type="number" min={2} max={20} value={n} onChange={(e) => setN(Math.min(20, Math.max(2, Number(e.target.value) || 2)))} className="input w-20" />
      <span>
        people:{" "}
        {extra === 0 ? (
          <>
            <b className="font-mono">₹{each.toLocaleString("en-IN")}</b> each
          </>
        ) : (
          <>
            <b className="font-mono">₹{(each + 1).toLocaleString("en-IN")}</b> for {extra} of you and <b className="font-mono">₹{each.toLocaleString("en-IN")}</b> for {n - extra}
            <span className="text-muted"> (adds up to exactly ₹{total.toLocaleString("en-IN")})</span>
          </>
        )}
      </span>
    </div>
  );
}
