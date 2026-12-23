"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

const SPICE = ["", "mild", "gentle", "medium", "hot", "very hot"];

/** What Genie has learned from the person's ratings, and a way to forget it. */
export function LearnedTastes({ spice, ratings, usual }: { spice?: number; ratings: number; usual: { name: string; restaurant: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function forget() {
    setBusy(true);
    await fetch("/api/me/preferences", { method: "DELETE" });
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="font-bold">Spice comfort</p>
        {spice ? (
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <span>
              Up to <b>{spice}/5 ({SPICE[spice]})</b>, from {ratings} rating{ratings === 1 ? "" : "s"} after delivery. Genie suggests dishes at or below it unless you ask for spicier.
            </span>
            <button onClick={forget} disabled={busy} className="btn btn-ghost btn-sm">
              {busy ? "Forgetting…" : "Forget it"}
            </button>
          </div>
        ) : (
          <p className="mt-1 text-ink-2">Nothing learned yet. Rate an order&apos;s spice after delivery (too hot, just right, too mild) and Genie will remember.</p>
        )}
      </div>
      <div>
        <p className="font-bold">Your usual</p>
        {usual.length ? (
          <p className="mt-1 text-ink-2">
            {usual.map((u) => `${u.name} from ${u.restaurant}`).join(" · ")}. Worked out from your past orders when you say &quot;my usual&quot;; nothing else is kept.
          </p>
        ) : (
          <p className="mt-1 text-ink-2">No past orders yet.</p>
        )}
      </div>
      <p className="text-xs text-muted">What Genie learns only guides suggestions. It never loosens your diet, allergies or limits.</p>
    </div>
  );
}
