"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Address = { label: string; line: string; locality: string; city: string };

/** Saved addresses: switch where orders go (another city too), add, remove. */
export function AddressBook({ current: initialCurrent, saved: initialSaved, cities }: { current: Address; saved: Address[]; cities: Record<string, string[]> }) {
  const router = useRouter();
  const [current, setCurrent] = useState(initialCurrent);
  const [saved, setSaved] = useState(initialSaved);
  const [form, setForm] = useState({ label: "", city: Object.keys(cities)[0], locality: cities[Object.keys(cities)[0]][0] });
  const [msg, setMsg] = useState("");

  async function call(method: string, payload: unknown) {
    const r = await fetch("/api/me/addresses", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(j.message ?? "That didn't work.");
      return null;
    }
    return j;
  }
  async function use(label: string) {
    const j = await call("PUT", { label });
    if (!j) return;
    setCurrent(j.current);
    setMsg(j.cityChanged ? `Delivering to ${label} in ${j.current.city} now. Your dabba was emptied: its restaurant can't deliver there.` : `Delivering to ${label} now.`);
    router.refresh();
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const j = await call("POST", form);
    if (!j) return;
    setSaved(j.saved);
    setForm((f) => ({ ...f, label: "" }));
    setMsg(`Saved ${j.added.label}.`);
  }
  async function remove(label: string) {
    const j = await call("DELETE", { label });
    if (j) setSaved(j.saved);
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {saved.map((a) => {
          const inUse = a.label === current.label && a.city === current.city && a.locality === current.locality;
          return (
            <li key={`${a.label}-${a.city}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink/15 px-3 py-2 text-sm">
              <span>
                <b>{a.label}</b> · {a.locality}, {a.city}
                {inUse && <span className="ml-2 chip bg-lime text-[11px]">delivering here</span>}
              </span>
              {!inUse && (
                <span className="flex gap-2">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => use(a.label)}>
                    Deliver here
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => remove(a.label)} aria-label={`Remove ${a.label}`}>
                    Remove
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-4">
        <label className="text-sm font-bold">
          Name
          <input className="input mt-1 w-full" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Office, Mum's place…" required maxLength={30} />
        </label>
        <label className="text-sm font-bold">
          City
          <select className="input mt-1 w-full" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value, locality: cities[e.target.value][0] })}>
            {Object.keys(cities).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-bold">
          Area
          <select className="input mt-1 w-full" value={form.locality} onChange={(e) => setForm({ ...form, locality: e.target.value })}>
            {cities[form.city].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary self-end">Save address</button>
      </form>
      {msg && (
        <p role="status" className="text-sm font-bold">
          {msg}
        </p>
      )}
    </div>
  );
}
