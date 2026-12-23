"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/**
 * A crisp canvas of a fixed logical size (scaled for the screen's pixel density) and an animation
 * loop that runs only while `running` is true. `frame` gets the seconds since the last frame,
 * capped so a background tab doesn't teleport the game.
 */
export function useCanvasLoop(W: number, H: number, running: boolean, frame: (ctx: CanvasRenderingContext2D, dt: number) => void) {
  const ref = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef(frame);
  // The latest frame function, without restarting the loop on every render.
  useLayoutEffect(() => {
    frameRef.current = frame;
  });

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = W * dpr;
    c.height = H * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    frameRef.current(ctx, 0);
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      frameRef.current(ctx, dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [W, H, running]);

  return ref;
}

/** Best score per game, kept in this browser only. */
export function bestScore(key: string, score?: number): number {
  if (typeof localStorage === "undefined") return 0;
  const k = `dabba-best-${key}`;
  const best = Number(localStorage.getItem(k) ?? 0);
  if (score != null && score > best) {
    localStorage.setItem(k, String(score));
    return score;
  }
  return best;
}

export const INK = "#16120f";
export const PAPER = "#fff7e8";
export const HALDI = "#ffc83d";
export const CHILLI = "#cc3620";
export const LIME = "#c6ff3d";
export const STEEL = "#d9dee3";
export const TRAIN = "#7a1f2b";
export const SKY = "#8ed1fc";
export const SKIN = "#c98b5e";

/** A rounded rectangle with the site's chunky ink outline. */
export function sticker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, r = 6) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
}
