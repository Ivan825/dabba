"use client";

import { useRef, useState } from "react";
import { LOCAL, doorCentre, jumpLocal, newLocal, stepLocal, type LocalState } from "@/lib/games";
import { drawDabbawala } from "./dabbawala-sprite";
import { HALDI, INK, PAPER, TRAIN, bestScore, sticker, useCanvasLoop } from "./use-canvas-loop";

const H = 200;
const PLATFORM = 170;

/** Catch the Local: jump in when the open door is right in front of you. */
export function CatchTheLocal() {
  const [phase, setPhase] = useState<"ready" | "running" | "over">("ready");
  const [view, setView] = useState({ caught: 0, lives: 3 });
  const [best, setBest] = useState(() => bestScore("local"));
  const state = useRef<LocalState>(newLocal());
  const t = useRef(0);

  const start = () => {
    state.current = newLocal();
    setView({ caught: 0, lives: 3 });
    setPhase("running");
  };
  const jump = () => {
    if (phase !== "running") return start();
    state.current = jumpLocal(state.current);
    sync();
  };
  const sync = () => {
    const s = state.current;
    setView({ caught: s.caught, lives: s.lives });
    if (s.over) {
      setBest(bestScore("local", s.caught));
      setPhase("over");
    }
  };

  const ref = useCanvasLoop(LOCAL.W, H, phase === "running", (ctx, dt) => {
    t.current += dt;
    const before = state.current.lives;
    state.current = stepLocal(state.current, dt);
    draw(ctx, state.current, t.current);
    if (state.current.lives !== before) sync();
  });

  return (
    <div>
      <div
        role="application"
        tabIndex={0}
        aria-label="Catch the Local. Press space when the open door is in front of the dabbawala."
        className="relative outline-none focus-visible:ring-4 focus-visible:ring-haldi"
        onKeyDown={(e) => {
          if (e.key === " ") {
            e.preventDefault();
            jump();
          }
        }}
        onPointerDown={jump}
      >
        <canvas ref={ref} style={{ width: "100%", aspectRatio: `${LOCAL.W} / ${H}` }} className="block rounded-xl border-[2.5px] border-ink bg-paper" />
        {phase !== "running" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl bg-paper/80 text-center">
            <p className="display text-2xl font-extrabold">{phase === "over" ? `Platform closed: ${view.caught} trains` : "Catch the Local"}</p>
            <p className="max-w-md text-sm text-ink-2">The 8:12 fast won&apos;t wait. Tap (or press space) when the open door is right in front of you. Each train is faster.</p>
            <button className="btn btn-primary btn-sm mt-2" onClick={(e) => {
              e.stopPropagation();
              start();
            }}>
              {phase === "over" ? "Next train" : "Start"}
            </button>
          </div>
        )}
      </div>
      <p className="mt-2 font-mono text-sm">
        {view.caught} caught · {"❤️".repeat(Math.max(0, view.lives))} · best {best} <span className="text-xs text-muted">· tap or space to jump</span>
      </p>
    </div>
  );
}

function draw(ctx: CanvasRenderingContext2D, s: LocalState, t: number) {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, LOCAL.W, H);
  // the train: maroon and cream, one door open
  const x = s.trainX;
  sticker(ctx, x, 40, LOCAL.TRAIN_W, 112, TRAIN, 10);
  ctx.fillStyle = "#f3e3c3";
  ctx.fillRect(x + 4, 92, LOCAL.TRAIN_W - 8, 14);
  for (let wx = x + 40; wx < x + LOCAL.TRAIN_W - 40; wx += 80) {
    if (Math.abs(wx + 20 - (x + s.doorAt)) < 60) continue;
    sticker(ctx, wx, 54, 40, 28, "#bfe4fb", 4);
  }
  const d = doorCentre(s);
  sticker(ctx, d - s.doorW / 2, 50, s.doorW, 102, "#2a1d16", 4);
  ctx.fillStyle = HALDI;
  ctx.font = "bold 11px system-ui";
  ctx.fillText("FAST", x + 20, 72);
  // platform edge with the yellow line
  ctx.fillStyle = "#cfc6b5";
  ctx.fillRect(0, PLATFORM - 12, LOCAL.W, H);
  ctx.fillStyle = HALDI;
  ctx.fillRect(0, PLATFORM - 12, LOCAL.W, 5);
  ctx.fillStyle = INK;
  ctx.fillRect(0, PLATFORM - 12, LOCAL.W, 2);
  // where to jump from
  ctx.strokeStyle = INK;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(LOCAL.PLAYER_X, 40);
  ctx.lineTo(LOCAL.PLAYER_X, PLATFORM - 12);
  ctx.stroke();
  ctx.setLineDash([]);
  drawDabbawala(ctx, LOCAL.PLAYER_X - 14, PLATFORM - 12, s.last === "caught" && s.trainX < -LOCAL.TRAIN_W + 120 ? "jump" : "stand", t);
  if (s.wait > 0 || s.trainX + LOCAL.TRAIN_W < 0) {
    ctx.fillStyle = INK;
    ctx.font = "bold 14px system-ui";
    ctx.textAlign = "right";
    ctx.fillText("next train coming…", LOCAL.W - 14, 24);
    ctx.textAlign = "left";
  }
  if (s.last) {
    ctx.fillStyle = s.last === "caught" ? "#1f8f4e" : "#cc3620";
    ctx.font = "bold 16px system-ui";
    ctx.fillText(s.last === "caught" ? "✓ on board" : "✗ missed it", 14, 24);
  }
}
