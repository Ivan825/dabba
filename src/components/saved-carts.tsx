"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

/** "Save for later" in the cart: name it and keep it. */
export function SaveCartButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  if (msg) return <p role="status" className="text-xs font-bold">{msg}</p>;
  if (!open)
    return (
      <button type="button" className="text-xs font-bold underline" onClick={() => setOpen(true)}>
        Save for later
      </button>
    );
  return (
    <form
      className="flex gap-1"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await fetch("/api/carts/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
        const j = await r.json().catch(() => ({}));
        setMsg(r.ok ? `Saved as “${j.name}”. Find it on Orders.` : (j.message ?? "Couldn't save it."));
      }}
    >
      <label htmlFor="save-cart" className="sr-only">
        Name this dabba
      </label>
      <input id="save-cart" className="input flex-1 py-1 text-xs" value={name} onChange={(e) => setName(e.target.value)} placeholder="Friday thali" maxLength={40} autoFocus />
      <button className="btn btn-primary btn-sm">Save</button>
    </form>
  );
}

type Saved = { id: string; name: string; items: { dish_id: string; quantity: number; name: string }[]; saved_at: string };

/** The saved dabbas on Orders: put one back in the cart (checked again), or remove it. */
export function SavedCarts({ initial }: { initial: Saved[] }) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [msg, setMsg] = useState("");
  if (!saved.length) return <p className="text-sm text-muted">Nothing saved yet. Use “Save for later” in your dabba.</p>;
  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {saved.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink/15 px-3 py-2 text-sm">
            <span>
              <b>{s.name}</b> · {s.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={async () => {
                  const r = await fetch("/api/carts/saved", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ restore: s.id }) });
                  const j = await r.json().catch(() => ({}));
                  if (!r.ok) return setMsg(j.message ?? "Couldn't restore it.");
                  if (j.skipped?.length) setMsg(`Restored, except: ${j.skipped.map((x: { reason: string }) => x.reason).join(" ")}`);
                  else router.push("/checkout");
                }}
              >
                Put in my dabba
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`Remove ${s.name}`}
                onClick={async () => {
                  await fetch("/api/carts/saved", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: s.id }) });
                  setSaved((xs) => xs.filter((x) => x.id !== s.id));
                }}
              >
                Remove
              </button>
            </span>
          </li>
        ))}
      </ul>
      {msg && (
        <p role="status" className="text-sm font-bold">
          {msg}
        </p>
      )}
    </div>
  );
}
