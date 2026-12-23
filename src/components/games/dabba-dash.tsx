"use client";

import { useRef, useState } from "react";
import { DASH, dashScore, newDash, stepDash, type DashState } from "@/lib/games";
import { drawDabbawala } from "./dabbawala-sprite";
import { HALDI, INK, PAPER, SKY, bestScore, sticker, useCanvasLoop } from "./use-canvas-loop";

/** Dabba Dash: an endless run. Jump parked scooties and kaali-peeli cabs, duck under the wires. */
export function DabbaDash() {
  const [phase, setPhase] = useState<"ready" | "running" | "over">("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() => bestScore("dash"));
  const state = useRef<DashState>(newDash());
  const input = useRef({ jump: false, duck: false });
  const t = useRef(0);
  const crashedAt = useRef<number | null>(null);

  const start = () => {
    state.current = newDash();
    t.current = 0;
    crashedAt.current = null;
    setScore(0);
    setPhase("running");
  };

  const ref = useCanvasLoop(DASH.W, DASH.H, phase === "running", (ctx, dt) => {
    t.current += dt;
    const s = (state.current = stepDash(state.current, dt, input.current));
    input.current.jump = false;
    if (s.over && crashedAt.current === null) crashedAt.current = t.current;
    const crashAge = crashedAt.current === null ? 0 : t.current - crashedAt.current;
    draw(ctx, s, t.current, crashedAt.current === null ? null : crashAge);
    if (dt && !s.over) setScore(dashScore(s));
    // Let the tumble play out before the "Spilled!" card.
    if (s.over && crashAge > 1 && phase === "running") {
      setBest(bestScore("dash", dashScore(s)));
      setPhase("over");
    }
  });

  const press = (k: "jump" | "duck", down = true) => {
    if (phase !== "running") {
      if (down && k === "jump") start();
      return;
    }
    if (k === "jump") input.current.jump = down;
    else input.current.duck = down;
  };

  return (
    <div>
      <div
        role="application"
        tabIndex={0}
        aria-label="Dabba Dash. Space or up arrow to jump over tiffins and taxis, down arrow to duck under wires."
        className="relative outline-none focus-visible:ring-4 focus-visible:ring-haldi"
        onKeyDown={(e) => {
          if ([" ", "ArrowUp", "w"].includes(e.key)) {
            e.preventDefault();
            press("jump");
          }
          if (["ArrowDown", "s"].includes(e.key)) {
            e.preventDefault();
            press("duck");
          }
        }}
        onKeyUp={(e) => {
          if (["ArrowDown", "s"].includes(e.key)) press("duck", false);
        }}
        onPointerDown={() => press("jump")}
      >
        <canvas ref={ref} style={{ width: "100%", aspectRatio: `${DASH.W} / ${DASH.H}` }} className="block rounded-xl border-[2.5px] border-ink bg-paper" />
        {phase !== "running" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl bg-paper/80 text-center">
            <p className="display text-2xl font-extrabold">{phase === "over" ? `Spilled! ${score} m` : "Dabba Dash"}</p>
            <p className="text-sm text-ink-2">Jump the parked scooties and kaali-peeli cabs. Duck under the wires.</p>
            <button className="btn btn-primary btn-sm mt-2" onClick={(e) => {
              e.stopPropagation();
              start();
            }}>
              {phase === "over" ? "Run again" : "Start running"}
            </button>
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-sm">
        <span className="font-mono">
          {score} m · best {best} m
        </span>
        <span className="flex gap-2 sm:hidden">
          <button className="btn btn-ghost btn-sm" onPointerDown={() => press("jump")}>Jump</button>
          <button className="btn btn-ghost btn-sm" onPointerDown={() => press("duck")} onPointerUp={() => press("duck", false)} onPointerLeave={() => press("duck", false)}>
            Duck
          </button>
        </span>
        <span className="hidden text-xs text-muted sm:inline">Space / ↑ jump · ↓ duck</span>
      </div>
    </div>
  );
}

/**
 * Low-hanging Mumbai cables strung between two electric poles. The lowest cable sags to exactly
 * `low` (the height that hits a standing or jumping runner), so what you see is what you hit.
 */
function wires(ctx: CanvasRenderingContext2D, x: number, w: number, low: number, ground: number) {
  const cx = x + w / 2;
  const half = 64;
  const top = ground - 118;
  // the poles, drawn as background scenery the runner passes in front of
  for (const px of [cx - half, cx + half]) {
    ctx.fillStyle = "#8a7a68";
    ctx.fillRect(px - 2.5, top - 6, 5, ground - top + 6);
    ctx.fillRect(px - 9, top - 2, 18, 3.5);
  }
  // four cables; a quadratic curve's lowest point is halfway between its ends and its control point
  ctx.lineCap = "round";
  for (let k = 0; k < 4; k++) {
    const lowest = low - k * 5;
    const end = top + k * 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - half, end);
    ctx.quadraticCurveTo(cx, 2 * lowest - end, cx + half, end);
    ctx.lineWidth = k === 0 ? 2.6 : 1.8;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  // a tangle hanging off the lowest cable, the way Mumbai wires do
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(cx - 6, low + 1, 5, 2.5, 0.3, 0, Math.PI * 2);
  ctx.ellipse(cx + 3, low + 2, 4, 2, -0.4, 0, Math.PI * 2);
  ctx.stroke();
}

const SCOOTY_COLOURS = ["#2fbf71", "#8ed1fc", "#cc3620", "#ffc83d", "#c6ff3d"];

function scooty(ctx: CanvasRenderingContext2D, x: number, ground: number, w: number, h: number, colour: string) {
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = INK;
  // wheels
  for (const wx of [x + 8, x + w - 8]) {
    ctx.beginPath();
    ctx.arc(wx, ground - 6, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#3a332e";
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, ground - 6, 2, 0, Math.PI * 2);
    ctx.fillStyle = "#d9dee3";
    ctx.fill();
  }
  // body: a rounded rear, a floorboard, and the front shield rising to the handlebar
  ctx.beginPath();
  ctx.moveTo(x + 2, ground - 9);
  ctx.quadraticCurveTo(x, ground - 22, x + 12, ground - 21);
  ctx.lineTo(x + 22, ground - 21);
  ctx.lineTo(x + 24, ground - 11);
  ctx.lineTo(x + w - 12, ground - 11);
  ctx.lineTo(x + w - 9, h > 0 ? ground - h + 4 : ground - 26);
  ctx.lineTo(x + w - 4, ground - h + 4);
  ctx.lineTo(x + w - 2, ground - 9);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.stroke();
  // seat, handlebar, headlight, mirror
  sticker(ctx, x + 6, ground - 26, 17, 5, INK, 2.5);
  ctx.beginPath();
  ctx.moveTo(x + w - 10, ground - h + 3);
  ctx.lineTo(x + w - 1, ground - h + 1);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w - 3, ground - h + 8, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = "#fff7c2";
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + w - 8, ground - h + 2);
  ctx.lineTo(x + w - 10, ground - h - 3);
  ctx.stroke();
}

function draw(ctx: CanvasRenderingContext2D, s: DashState, t: number, crashAge: number | null) {
  const { W, H, GROUND } = DASH;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  // skyline that scrolls slowly
  ctx.fillStyle = "#f2dcb0";
  for (let i = 0; i < 9; i++) {
    const x = ((i * 110 - s.dist * 0.15) % (W + 110) + W + 110) % (W + 110) - 110;
    const h = 40 + ((i * 37) % 50);
    ctx.fillRect(x, GROUND - h, 70, h);
  }
  // road with dashes
  ctx.fillStyle = INK;
  ctx.fillRect(0, GROUND, W, 3);
  for (let i = 0; i < 20; i++) {
    const x = ((i * 60 - s.dist) % W + W) % W;
    ctx.fillRect(x, GROUND + 14, 26, 2);
  }
  for (const o of s.obstacles) {
    if (o.kind === "scooty") {
      // a wide one is two scooties parked side by side
      const one = o.w > 60 ? (o.w - 4) / 2 : o.w;
      scooty(ctx, o.x, GROUND, one, o.h, SCOOTY_COLOURS[(o.look ?? 0) % SCOOTY_COLOURS.length]);
      if (o.w > 60) scooty(ctx, o.x + one + 4, GROUND, one, o.h, SCOOTY_COLOURS[((o.look ?? 0) + 2) % SCOOTY_COLOURS.length]);
    } else if (o.kind === "taxi") {
      // a kaali-peeli: black below, yellow on top
      sticker(ctx, o.x + 12, GROUND - o.h, o.w - 24, 16, HALDI, 5);
      sticker(ctx, o.x, GROUND - o.h + 14, o.w, 16, INK, 5);
      ctx.fillStyle = SKY;
      ctx.fillRect(o.x + 17, GROUND - o.h + 4, 18, 8);
      ctx.fillRect(o.x + 41, GROUND - o.h + 4, 18, 8);
      for (const wx of [o.x + 16, o.x + o.w - 16]) {
        ctx.beginPath();
        ctx.arc(wx, GROUND - 3, 6, 0, Math.PI * 2);
        ctx.fillStyle = "#555";
        ctx.fill();
      }
    } else {
      wires(ctx, o.x, o.w, o.h, GROUND);
    }
  }
  // Every 100 m, a flash, so you feel it speeding up (as the classic runner blinks its score).
  const m = Math.floor(s.dist / 10);
  if (m >= 100 && m % 100 < 12 && crashAge === null) {
    ctx.font = "800 22px system-ui";
    ctx.fillStyle = INK;
    ctx.textAlign = "right";
    ctx.fillText(`${Math.floor(m / 100) * 100} m! faster…`, W - 16, 34);
    ctx.textAlign = "left";
  }
  const pose = crashAge !== null ? "crash" : s.y > 0 ? "jump" : s.ducking ? "duck" : "run";
  drawDabbawala(ctx, DASH.X, GROUND - s.y, pose, t, crashAge ?? 0);
}
