"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PreviewCard, type Preview } from "./genie/pieces";

export function Checkout() {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [yeses, setYeses] = useState(0);
  const [error, setError] = useState("");

  async function doPreview() {
    setError("");
    const r = await fetch("/api/orders/preview", { method: "POST" });
    const j = await r.json();
    if (r.ok) {
      setPreview(j);
      setYeses(0);
    } else setError(j.message);
  }
  async function place() {
    if (!preview) return;
    const needed = preview.required_acknowledgements.includes("HIGH_VALUE") ? 2 : 1;
    if (yeses + 1 < needed) {
      setYeses(yeses + 1);
      return;
    }
    const r = await fetch("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ confirmation_id: preview.confirmation_id, acknowledgements: preview.required_acknowledgements }),
    });
    const j = await r.json();
    if (r.ok) router.push(`/orders/${j.order_id}`);
    else setError(j.message);
  }

  return (
    <div className="space-y-4">
      {!preview ? (
        <button className="btn btn-primary w-full text-lg" onClick={doPreview}>
          Preview order →
        </button>
      ) : (
        <>
          <PreviewCard p={preview} yesesNeeded={preview.required_acknowledgements.includes("HIGH_VALUE") ? 2 - yeses : 1} live onYes={place} onChange={() => setPreview(null)} />
          {yeses > 0 && <p className="rounded-lg border-2 border-ink bg-haldi px-3 py-2 text-sm font-bold">Sure? That&apos;s ₹{preview.total.toLocaleString("en-IN")}. Tap yes once more.</p>}
        </>
      )}
      {error && <p className="sticker bg-chilli/10 px-3 py-2 text-sm font-semibold text-chilli">{error}</p>}
    </div>
  );
}
