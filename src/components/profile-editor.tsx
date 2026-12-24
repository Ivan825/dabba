"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProfileFields } from "./auth-forms";

export function ProfileEditor({ initial }: { initial: { name: string; diet: string; allergens: string[]; budget: number; city: string; locality: string } }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [p, setP] = useState({ diet: initial.diet, allergens: initial.allergens, budget: initial.budget, city: initial.city, locality: initial.locality });
  const [saved, setSaved] = useState("");
  // The allergy list this page started from, so saving applies only the changes made here.
  const [base, setBase] = useState(initial.allergens);
  const [toRemove, setToRemove] = useState<{ names: string[]; message: string } | null>(null);
  async function save(confirmRemove = false) {
    const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, ...p, allergens_base: base, ...(confirmRemove ? { confirm_remove: true } : {}) }) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 409 && j.error === "CONFIRM_REMOVE") {
      setToRemove({ names: j.remove, message: j.message });
      setSaved("");
      return;
    }
    setToRemove(null);
    if (r.ok) {
      setBase(j.allergens ?? p.allergens);
      setP((x) => ({ ...x, allergens: j.allergens ?? x.allergens }));
    }
    setSaved(r.ok ? "Saved. Genie and every connected AI now use this." : "Could not save.");
    router.refresh();
  }
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        await save();
      }}
    >
      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <ProfileFields value={p} onChange={setP} />
      {toRemove && (
        <div role="alertdialog" aria-labelledby="remove-allergy" className="rounded-xl border-2 border-chilli bg-chilli/10 p-3 text-sm">
          <p id="remove-allergy" className="font-bold">{toRemove.message}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-sm border-chilli text-chilli" onClick={() => save(true)}>
              Yes, remove {toRemove.names.join(", ").replace(/_/g, " ")}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setP((x) => ({ ...x, allergens: [...new Set([...x.allergens, ...toRemove.names])] })); setToRemove(null); }}>
              Keep it
            </button>
          </div>
        </div>
      )}
      <button className="btn btn-primary">Save</button>
      {saved && <p className="text-sm font-semibold">{saved}</p>}
    </form>
  );
}
