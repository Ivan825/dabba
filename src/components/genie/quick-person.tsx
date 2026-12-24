"use client";
import { useState } from "react";

const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "shellfish"];

/**
 * Add someone you order for without leaving the chat. Only the signed-in person can save it
 * (the profile API refuses assistant tokens), and allergies must be chosen or "none" ticked:
 * nobody is saved with allergies unknown.
 */
export function QuickPerson({ relation }: { relation: string }) {
  const [name, setName] = useState(relation.charAt(0).toUpperCase() + relation.slice(1));
  const [diet, setDiet] = useState<(typeof DIETS)[number] | "">("");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [msg, setMsg] = useState("");
  const [saved, setSaved] = useState(false);
  const ready = name.trim() && diet && (none || allergens.length > 0);

  async function save() {
    const me = await fetch("/api/me").then((r) => (r.ok ? r.json() : null));
    if (!me) return setMsg("Couldn't read your profile.");
    const household = [...(me.household ?? []), { name: name.trim().slice(0, 30), diet, allergens: none ? [] : allergens }];
    const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ household }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(j.message ?? "Couldn't save.");
    setSaved(true);
    setMsg(`Saved ${name.trim()}. Now tell Genie what to get for ${name.trim()}.`);
  }

  if (saved) return <p role="status" className="mt-2 rounded-xl border-2 border-ink bg-mint px-3 py-1.5 text-center text-sm font-bold">{msg}</p>;
  return (
    <div className="mt-2 space-y-2 rounded-xl border-2 border-ink bg-white p-3 text-left text-sm">
      <label className="block font-bold">
        Name
        <input className="input mt-1 w-full py-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} />
      </label>
      <div role="group" aria-label="Diet" className="flex flex-wrap gap-1">
        {DIETS.map((d) => (
          <button key={d} type="button" aria-pressed={diet === d} className={`chip ${diet === d ? "bg-lime" : ""}`} onClick={() => setDiet(d)}>
            {d}
          </button>
        ))}
      </div>
      <div role="group" aria-label="Allergies" className="flex flex-wrap gap-1">
        {ALLERGENS.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={allergens.includes(a)}
            disabled={none}
            className={`chip text-[11px] ${allergens.includes(a) ? "bg-chilli text-white" : ""}`}
            onClick={() => setAllergens(allergens.includes(a) ? allergens.filter((x) => x !== a) : [...allergens, a])}
          >
            no {a.replace("_", " ")}
          </button>
        ))}
      </div>
      <label className="flex items-center gap-2 text-xs font-semibold">
        <input type="checkbox" checked={none} onChange={(e) => (setNone(e.target.checked), setAllergens([]))} /> No allergies (I&apos;ve checked)
      </label>
      <button type="button" className="btn btn-primary btn-sm w-full" disabled={!ready} onClick={save}>
        Save {name.trim() || "them"}
      </button>
      {msg && <p className="text-xs font-bold">{msg}</p>}
    </div>
  );
}
