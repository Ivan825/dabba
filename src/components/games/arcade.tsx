"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

// Browser-only: canvases, keyboard and the best scores kept in localStorage.
const loading = () => <div className="aspect-[18/5] animate-pulse rounded-xl border-[2.5px] border-ink bg-paper-2" />;
const DabbaDash = dynamic(() => import("./dabba-dash").then((m) => m.DabbaDash), { ssr: false, loading });
const TiffinSort = dynamic(() => import("./tiffin-sort").then((m) => m.TiffinSort), { ssr: false, loading });
const CatchTheLocal = dynamic(() => import("./catch-the-local").then((m) => m.CatchTheLocal), { ssr: false, loading });

const GAMES = [
  { id: "dash", name: "Dabba Dash", blurb: "Run the route", Game: DabbaDash },
  { id: "sort", name: "Tiffin Sort", blurb: "Read the code", Game: TiffinSort },
  { id: "local", name: "Catch the Local", blurb: "Mind the gap", Game: CatchTheLocal },
] as const;

/** The dabbawala minigames, one at a time. */
export function Arcade() {
  const [active, setActive] = useState<(typeof GAMES)[number]["id"]>("dash");
  const { Game } = GAMES.find((g) => g.id === active)!;
  return (
    <div>
      <div role="tablist" aria-label="Minigames" className="mb-3 flex flex-wrap gap-2">
        {GAMES.map((g) => (
          <button
            key={g.id}
            role="tab"
            aria-selected={g.id === active}
            onClick={() => setActive(g.id)}
            className={`chip px-3 py-1.5 text-sm ${g.id === active ? "bg-ink text-paper" : "bg-white hover:bg-haldi"}`}
          >
            {g.name} <span className="ml-1 text-xs opacity-80">· {g.blurb}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel">
        <Game key={active} />
      </div>
    </div>
  );
}

/** "Waiting for your dabba?" on a live order: a bold invitation, the games open right there. */
export function WaitingGames() {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t-2 border-dashed border-ink/30 px-4 py-3">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="sticker flex w-full items-center justify-between gap-3 bg-lime px-4 py-3 text-left transition hover:-translate-y-0.5"
      >
        <span>
          <span className="display block text-lg font-extrabold">{open ? "Hide the games" : "🎮 Waiting for your dabba? Play while it cooks"}</span>
          {!open && <span className="block text-xs font-semibold text-ink-2">Dabba Dash · Tiffin Sort · Catch the Local</span>}
        </span>
        <span className="display text-2xl font-extrabold" aria-hidden>
          {open ? "×" : "▶"}
        </span>
      </button>
      {open && (
        <div className="mt-3">
          <Arcade />
        </div>
      )}
    </div>
  );
}
