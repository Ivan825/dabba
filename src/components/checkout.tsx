"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PreviewCard, type Preview } from "./genie/pieces";

export function Checkout() {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [yeses, setYeses] = useState(0);
  const [stepUp, setStepUp] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [payment, setPayment] = useState<"cod" | "upi">("cod");
  const [promo, setPromo] = useState("");

  async function doPreview() {
    setError("");
    const r = await fetch("/api/orders/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(promo.trim() ? { promo_code: promo.trim() } : {}) });
    const j = await r.json();
    if (r.ok) {
      setPreview(j);
      setYeses(0);
      setStepUp(null);
    } else setError(j.message);
  }
  // Each tap is a real call. Above ₹2,000 the first one places nothing and returns a one-time
  // step-up code; the second tap sends it back. The server enforces this, not this component.
  async function place() {
    if (!preview) return;
    const r = await fetch("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        confirmation_id: preview.confirmation_id,
        acknowledgements: preview.required_acknowledgements.filter((a) => a !== "HIGH_VALUE"),
        ...(stepUp ? { step_up_code: stepUp } : {}),
        payment,
      }),
    });
    const j = await r.json();
    if (r.ok) router.push(`/orders/${j.order_id}`);
    else if (j.error === "SECOND_CONFIRMATION_REQUIRED" && j.step_up_code) {
      setStepUp(j.step_up_code);
      setYeses(1);
    } else {
      setStepUp(null);
      setError(j.message);
    }
  }

  return (
    <div className="space-y-4">
      {!preview ? (
        <>
          <label className="flex items-center gap-2 text-sm font-bold">
            Promo code
            <input className="input flex-1 uppercase" value={promo} onChange={(e) => setPromo(e.target.value)} placeholder="optional, e.g. FIRSTDABBA" maxLength={30} />
          </label>
          <button className="btn btn-primary w-full text-lg" onClick={doPreview}>
            Preview order →
          </button>
        </>
      ) : (
        <>
          <fieldset className="sticker bg-white p-4 text-sm">
            <legend className="px-1 font-bold">Pay with</legend>
            <label className="mr-4 inline-flex items-center gap-2">
              <input type="radio" name="payment" checked={payment === "cod"} onChange={() => setPayment("cod")} /> Cash on delivery
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="radio" name="payment" checked={payment === "upi"} onChange={() => setPayment("upi")} /> UPI <span className="text-muted">(simulated: no money moves)</span>
            </label>
            {preview.promo && (
              <p className="mt-2 text-sm font-bold">
                {preview.promo.code}: −₹{preview.promo.discount} ({preview.promo.label})
              </p>
            )}
            <p className="mt-2 text-xs text-muted">
              ₹{preview.total.toLocaleString("en-IN")} includes ₹{(preview.gst_included ?? 0).toLocaleString("en-IN")} GST (5%, already in the menu prices).
            </p>
          </fieldset>
          <PreviewCard p={preview} yesesNeeded={preview.required_acknowledgements.includes("HIGH_VALUE") ? 2 - yeses : 1} live onYes={place} onChange={() => setPreview(null)} />
          {yeses > 0 && <p className="rounded-lg border-2 border-ink bg-haldi px-3 py-2 text-sm font-bold">Sure? That&apos;s ₹{preview.total.toLocaleString("en-IN")}. Tap yes once more.</p>}
        </>
      )}
      {error && <p className="sticker bg-chilli/10 px-3 py-2 text-sm font-semibold text-chilli">{error}</p>}
    </div>
  );
}
