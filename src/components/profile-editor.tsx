"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ProfileFields } from "./auth-forms";

export function ProfileEditor({ initial }: { initial: { name: string; diet: string; allergens: string[]; budget: number; city: string; locality: string } }) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [p, setP] = useState({ diet: initial.diet, allergens: initial.allergens, budget: initial.budget, city: initial.city, locality: initial.locality });
  const [saved, setSaved] = useState("");
  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, ...p }) });
        setSaved(r.ok ? "Saved. Genie and every connected AI now use this." : "Could not save.");
        router.refresh();
      }}
    >
      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <ProfileFields value={p} onChange={setP} />
      <button className="btn btn-primary">Save</button>
      {saved && <p className="text-sm font-semibold">{saved}</p>}
    </form>
  );
}
