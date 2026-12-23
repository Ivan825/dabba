"use client";

import { useRef, useState } from "react";
import { SORT_END, STATIONS, newSort, routeSort, stepSort, type SortState } from "@/lib/games";
import { INK, PAPER, STEEL, bestScore, sticker, useCanvasLoop } from "./use-canvas-loop";

const W = 720;
const H = 200;

/** Tiffin Sort: read the code painted on each tiffin and send it to the right station. */
export function TiffinSort() {
  const [phase, setPhase] = useState<"ready" | "running" | "over">("ready");
  const [view, setView] = useState({ score: 0, lives: 3 });
  const [best, setBest] = useState(() => bestScore("sort"));
  const state = useRef<SortState>(newSort());

  const start = () => {
    state.current = newSort();
    setView({ score: 0, lives: 3 });
    setPhase("running");
  };
  const route = (i: number) => {
    if (phase !== "running") return;
    state.current = routeSort(state.current, i);
    if (state.current.over) end();
  };
  const end = () => {
    setBest(bestScore("sort", state.current.score));
    setPhase("over");
  };

  const ref = useCanvasLoop(W, H, phase === "running", (ctx, dt) => {
    const s = (state.current = stepSort(state.current, dt));
    draw(ctx, s);
    if (dt && (s.score !== view.score || s.lives !== view.lives)) setView({ score: s.score, lives: s.lives });
    if (s.over && phase === "running") end();
  });

  return (
    <div>
      <div
        role="application"
        tabIndex={0}
        aria-label="Tiffin Sort. Press 1 for Churchgate, 2 for Dadar, 3 for Andheri to route the tiffin furthest along the belt."
        className="relative outline-none focus-visible:ring-4 focus-visible:ring-haldi"
        onKeyDown={(e) => {
          const i = ["1", "2", "3"].indexOf(e.key);
          if (i >= 0) {
            e.preventDefault();
            route(i);
          }
          if (e.key === " " && phase !== "running") {
            e.preventDefault();
            start();
          }
        }}
      >
        <canvas ref={ref} style={{ width: "100%", aspectRatio: `${W} / ${H}` }} className="block rounded-xl border-[2.5px] border-ink bg-paper" />
        {phase !== "running" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl bg-paper/80 text-center">
            <p className="display text-2xl font-extrabold">{phase === "over" ? `Shift over: ${view.score} tiffins` : "Tiffin Sort"}</p>
            <p className="max-w-md text-sm text-ink-2">Every tiffin carries its station&apos;s letter and colour. Send the one furthest along the belt to its station before it falls off.</p>
            <button className="btn btn-primary btn-sm mt-2" onClick={start}>
              {phase === "over" ? "Sort again" : "Start sorting"}
            </button>
          </div>
        )}
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2">
        {STATIONS.map((st, i) => (
          <button key={st.code} onClick={() => route(i)} className="chip justify-center py-2 text-sm text-white" style={{ background: st.color }}>
            {i + 1} · {st.name} ({st.code})
          </button>
        ))}
      </div>
      <p className="mt-2 font-mono text-sm">
        {view.score} sorted · {"❤️".repeat(Math.max(0, view.lives))} · best {best}
      </p>
    </div>
  );
}

function draw(ctx: CanvasRenderingContext2D, s: SortState) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // the belt
  sticker(ctx, 10, 120, SORT_END + 30, 26, "#e9d7b4", 10);
  ctx.fillStyle = INK;
  for (let x = 20; x < SORT_END + 30; x += 30) ctx.fillRect(x, 130, 14, 3);
  // the drop at the end
  ctx.fillStyle = INK;
  ctx.font = "bold 13px system-ui";
  ctx.fillText("end of belt", SORT_END - 40, 170);
  // tiffins
  for (const t of s.tiffins) {
    const st = STATIONS[t.station];
    for (let k = 0; k < 3; k++) sticker(ctx, 20 + t.x, 66 + k * 18, 40, 18, k === 1 ? st.color : STEEL, 4);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 14px system-ui";
    ctx.fillText(st.code, 20 + t.x + 15, 89);
  }
  const front = s.tiffins.length ? s.tiffins.reduce((a, b) => (b.x > a.x ? b : a)) : null;
  if (front) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(14 + front.x, 58, 52, 64);
    ctx.setLineDash([]);
    ctx.fillStyle = INK;
    ctx.font = "bold 11px system-ui";
    ctx.fillText("next", 26 + front.x, 52);
  }
  if (s.last) {
    ctx.font = "bold 16px system-ui";
    ctx.fillStyle = s.last === "right" ? "#1f8f4e" : "#cc3620";
    ctx.fillText(s.last === "right" ? "✓ on its way" : s.last === "wrong" ? "✗ wrong station" : "✗ fell off the belt", 16, 26);
  }
}
