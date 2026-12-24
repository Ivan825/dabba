"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Display menu ("Aa"): theme (system, light, dark), text size, and motion. Saved in this browser
 * and applied to <html> before first paint by THEME_SCRIPT, so a page never flashes the wrong theme.
 */
type Settings = { theme: "system" | "light" | "dark"; text: "normal" | "large"; motion: "system" | "reduce" };
const KEY = "dabba:display";
const DEFAULTS: Settings = { theme: "system", text: "normal", motion: "system" };

/** Inline in <head>: applies saved settings before the page is drawn. */
export const THEME_SCRIPT = `(function(){try{var s=JSON.parse(localStorage.getItem("${KEY}")||"{}");var d=document.documentElement;var t=s.theme||"system";if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";d.dataset.theme=t;if(s.text==="large")d.dataset.text="large";if(s.motion==="reduce")d.dataset.motion="reduce";}catch(e){}})();`;

function apply(s: Settings) {
  const d = document.documentElement;
  d.dataset.theme = s.theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : s.theme;
  if (s.text === "large") d.dataset.text = "large";
  else delete d.dataset.text;
  if (s.motion === "reduce") d.dataset.motion = "reduce";
  else delete d.dataset.motion;
}

export function DisplaySettings({ className = "" }: { className?: string }) {
  // Read once from this browser. The menu only renders when opened, so the server's render never differs.
  const [s, setS] = useState<Settings>(() => {
    if (typeof window === "undefined") return DEFAULTS;
    try {
      return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    } catch {
      return DEFAULTS;
    }
  });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const set = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    apply(next);
  };
  const choice = <K extends keyof Settings>(k: K, v: Settings[K], label: string) => (
    <button type="button" aria-pressed={s[k] === v} onClick={() => set({ [k]: v } as Partial<Settings>)} className={`rounded-full border-2 border-ink px-2 py-0.5 text-xs font-bold ${s[k] === v ? "bg-ink text-paper" : ""}`}>
      {label}
    </button>
  );

  return (
    <div className={`relative ${className}`} ref={box}>
      <button type="button" aria-expanded={open} aria-label="Display settings" onClick={() => setOpen((o) => !o)} className="rounded-full border-2 border-ink px-2 py-0.5 text-xs font-extrabold">
        Aa
      </button>
      {open && (
        <div role="dialog" aria-label="Display settings" className="sticker fixed right-2 top-24 z-50 w-60 space-y-3 p-3 text-sm sm:absolute sm:right-0 sm:top-9">
          <div>
            <p className="mb-1 font-bold">Theme</p>
            <div className="flex gap-1">
              {choice("theme", "system", "System")}
              {choice("theme", "light", "Light")}
              {choice("theme", "dark", "Dark")}
            </div>
          </div>
          <div>
            <p className="mb-1 font-bold">Text size</p>
            <div className="flex gap-1">
              {choice("text", "normal", "Normal")}
              {choice("text", "large", "Larger")}
            </div>
          </div>
          <div>
            <p className="mb-1 font-bold">Motion</p>
            <div className="flex gap-1">
              {choice("motion", "system", "As my device")}
              {choice("motion", "reduce", "Less motion")}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
