"use client";
import { useState } from "react";

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm btn-haldi"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1400);
      }}
    >
      {done ? "Copied ✓" : label}
    </button>
  );
}

export function Snippet({ title, code }: { title: string; code: string }) {
  return (
    <div className="sticker overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b-[2.5px] border-ink bg-paper-2 px-3 py-2">
        <span className="text-sm font-bold">{title}</span>
        <CopyButton text={code} />
      </div>
      <pre className="code-block rounded-none" tabIndex={0} role="region" aria-label="Code">{code}</pre>
    </div>
  );
}
