"use client";
import { useState } from "react";

/** Foods you'd rather not have: search ranks them last and Genie won't suggest them; never hidden, unlike allergies. */
export function DislikesEditor({ initial }: { initial: string[] }) {
  const [list, setList] = useState(initial);
  const [word, setWord] = useState("");
  const [msg, setMsg] = useState("");
  async function save(next: string[]) {
    const r = await fetch("/api/me/preferences", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ dislikes: next }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      setList(j.dislikes);
      setMsg("Saved.");
    } else setMsg(j.message ?? "Couldn't save.");
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink-2">Foods you&apos;d rather not have. Search shows them last and Genie won&apos;t suggest them, but they&apos;re never hidden. Allergies go above, and those are hidden.</p>
      <ul className="flex flex-wrap gap-2">
        {list.map((w) => (
          <li key={w} className="chip">
            {w}
            <button type="button" className="ml-1 font-bold" aria-label={`Remove ${w}`} onClick={() => save(list.filter((x) => x !== w))}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (word.trim()) void save([...list, word.trim()]);
          setWord("");
        }}
      >
        <label htmlFor="dislike" className="sr-only">
          A food you&apos;d rather not have
        </label>
        <input id="dislike" className="input flex-1" value={word} onChange={(e) => setWord(e.target.value)} placeholder="e.g. mushroom, karela" maxLength={30} />
        <button className="btn btn-primary btn-sm">Add</button>
      </form>
      {msg && (
        <p role="status" className="text-xs font-bold">
          {msg}
        </p>
      )}
    </div>
  );
}
