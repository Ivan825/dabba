"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

type Member = { name: string; diet: string; allergens: string[] };
const DIETS = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "shellfish"];

/** People you order for. Each dish tagged for someone must fit *their* rules, checked by the server. */
export function HouseholdEditor({ initial }: { initial: Member[] }) {
  const router = useRouter();
  const [members, setMembers] = useState<Member[]>(initial);
  const [msg, setMsg] = useState("");
  const set = (i: number, patch: Partial<Member>) => setMembers(members.map((m, j) => (j === i ? { ...m, ...patch } : m)));
  return (
    <div className="space-y-3">
      {members.map((m, i) => (
        <div key={i} className="rounded-xl border-2 border-ink/30 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input className="input max-w-[10rem] py-1" value={m.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Name" aria-label="Member name" />
            {DIETS.map((d) => (
              <button key={d} type="button" className={`chip ${m.diet === d ? "bg-lime" : ""}`} onClick={() => set(i, { diet: d })}>
                {d}
              </button>
            ))}
            <button type="button" className="ml-auto text-xs font-bold text-chilli underline" onClick={() => setMembers(members.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {ALLERGENS.map((a) => (
              <button
                key={a}
                type="button"
                className={`chip text-[11px] ${m.allergens.includes(a) ? "bg-chilli text-white" : ""}`}
                onClick={() => set(i, { allergens: m.allergens.includes(a) ? m.allergens.filter((x) => x !== a) : [...m.allergens, a] })}
              >
                no {a.replace("_", " ")}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        {members.length < 8 && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setMembers([...members, { name: "", diet: "veg", allergens: [] }])}>
            + Add someone
          </button>
        )}
        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={async () => {
            const r = await fetch("/api/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ household: members.filter((m) => m.name.trim()) }) });
            setMsg(r.ok ? "Saved. Tell Genie who a dish is for (\"a thali for Mom\") and their rules apply." : (await r.json()).message);
            router.refresh();
          }}
        >
          Save household
        </button>
      </div>
      {msg && <p className="text-sm font-semibold">{msg}</p>}
    </div>
  );
}
