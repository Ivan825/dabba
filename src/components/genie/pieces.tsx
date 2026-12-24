"use client";
import { SaveCartButton } from "@/components/saved-carts";
import { useT } from "@/components/i18n";
import { utteranceFor } from "@/lib/speech";
import { useEffect, useState } from "react";
import { timeLeft } from "@/lib/countdown";

export type Cart = {
  restaurant: { restaurant_id: string; name: string; is_open: boolean; city: string } | null;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number; veg_type: string; spice_level: number; allergens: string[]; for?: string[]; breaks_rules?: string[] }[];
  item_count: number;
  /** Bumped on every change; the chat never shows an older cart over a newer one. */
  cart_version?: number;
  total: number;
  eta_minutes: number;
  budget: number;
  limits: { diet: string; avoid_allergens: string[]; max_total?: number };
  deliver_to: string;
  warnings: string[];
};

export type Preview = {
  confirmation_id: string;
  restaurant: { name: string };
  items: { name: string; quantity: number; line_total: number }[];
  total: number;
  gst_included?: number;
  promo?: { code: string; label?: string; discount: number };
  eta_minutes: number;
  deliver_to: string;
  budget: number;
  required_acknowledgements: string[];
  expires_at: string;
  /** What the server checked and passed, in words. */
  checks_passed?: string[];
  /** The same order was placed this recently: maybe a double order. */
  repeat_of?: { order_id: string; minutes_ago: number };
  compared_to_last?: { line: string; difference: number };
  cross_contact_note?: string;
};

const LIDS = ["bg-chilli", "bg-haldi", "bg-lime", "bg-sky", "bg-mint"];
const vegDot = (v: string) => (v === "veg" ? "border-mint after:bg-mint" : v === "egg" ? "border-haldi after:bg-haldi" : "border-chilli after:bg-chilli");

export function VegMark({ type }: { type: string }) {
  return (
    <span
      title={type}
      className={`relative inline-block h-3.5 w-3.5 shrink-0 rounded-[3px] border-2 bg-white after:absolute after:inset-[2px] after:rounded-full ${vegDot(type)}`}
    />
  );
}

/** Dish-family art: an icon and colour per family, so menus and carts read at a glance. */
const FAMILIES: [RegExp, string, string][] = [
  [/biryani|pulao/i, "🍛", "#ffc83d"],
  [/dosa|uttapam|idli|vada|upma|appam/i, "🥞", "#fdecc8"],
  [/noodle|hakka|chowmein/i, "🍜", "#8ed1fc"],
  [/fried rice|jeera rice|lemon rice|curd rice|rice/i, "🍚", "#eef1f4"],
  [/manchurian|chilli|schezwan|momo|spring roll/i, "🥡", "#e8412c"],
  [/prawn|crab|lobster/i, "🦐", "#ffb4a2"],
  [/fish/i, "🐟", "#8ed1fc"],
  [/chicken|mutton|keema|kebab|tikka(?!.*paneer)/i, "🍗", "#f4a261"],
  [/egg|omelette/i, "🥚", "#fff3b0"],
  [/paneer|palak|dal|chole|rajma|kadai|makhani|masala|curry|thali/i, "🍲", "#c6ff3d"],
  [/paratha|naan|roti|kulcha|bhature|poori/i, "🫓", "#fdecc8"],
  [/pav|bhaji|dabeli|chaat|samosa|kachori|roll/i, "🥙", "#ffc83d"],
  [/salad|bowl|quinoa|sprouts|khichdi|millet|oats/i, "🥗", "#c6ff3d"],
  [/jamun|rasmalai|kheer|halwa|custard|kulfi|ice cream|brownie|payasam|ladoo|jalebi|rabri/i, "🍮", "#ffb4d0"],
];
export function DishArt({ name, size = 36 }: { name: string; size?: number }) {
  const [, icon, bg] = FAMILIES.find(([re]) => re.test(name)) ?? [/./, "🍽️", "#eef1f4"];
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-xl border-2 border-ink"
      style={{ width: size, height: size, background: bg, fontSize: size * 0.55, boxShadow: "2px 2px 0 #16120f" }}
    >
      {icon}
    </span>
  );
}

export function Spice({ level }: { level: number }) {
  return <span className="text-[11px]" title={`spice ${level}/5`}>{"🌶".repeat(Math.max(0, Math.min(level, 5))) || "mild"}</span>;
}

/** The cart as a steel tiffin carrier: one tier per dish, the restaurant on the lid. */
export function TiffinCart({ cart, onClear, onAdjust }: { cart: Cart | null; onClear?: () => void; onAdjust?: (dishId: string, goal: "cheaper" | "faster" | "milder" | "safe") => void }) {
  const t = useT();
  const empty = !cart || cart.items.length === 0;
  return (
    <div className="flex flex-col items-center">
      {/* handle */}
      <svg width="140" height="34" viewBox="0 0 140 34" aria-hidden>
        <path d="M20 34 Q70 -10 120 34" fill="none" stroke="#16120f" strokeWidth="6" strokeLinecap="round" />
      </svg>
      <div className="w-full">
        <div className="relative z-10 -mb-1 rounded-t-2xl border-[2.5px] border-ink bg-chilli px-4 py-2 text-white shadow-[4px_4px_0_0_#16120f]">
          <p className="text-[11px] font-bold uppercase tracking-widest">{t("yourDabba")}</p>
          <p className="display truncate text-lg font-extrabold">{empty ? t("empty") : cart!.restaurant?.name}</p>
        </div>
        {empty ? (
          <div className="rounded-b-2xl border-[2.5px] border-ink bg-steel px-4 py-8 text-center text-sm font-semibold text-ink-2 shadow-[4px_4px_0_0_#16120f]">
            {t("emptyHint")}
          </div>
        ) : (
          <div className="shadow-[4px_4px_0_0_#16120f]">
            {cart!.items.map((it, i) => (
              <div
                key={it.dish_id}
                className={`relative flex items-center gap-2 border-x-[2.5px] border-b-[2.5px] border-ink bg-gradient-to-b from-[#eef1f4] to-steel px-3 py-2.5 animate-pop ${i === cart!.items.length - 1 ? "rounded-b-2xl" : ""}`}
              >
                <span className={`h-6 w-2 rounded-full border-2 border-ink ${LIDS[i % LIDS.length]}`} />
                <DishArt name={it.name} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-sm font-bold">
                    <VegMark type={it.veg_type} /> <span translate="no">{it.name}</span>
                  </p>
                  <p className="text-[11px] text-ink-2">
                    ₹{it.unit_price} × {it.quantity} · <Spice level={it.spice_level} />
                    {it.for?.length ? <span className="ml-1 rounded bg-sky/60 px-1 font-bold">for {it.for.join(" & ")}</span> : null}
                  </p>
                  {it.breaks_rules?.length ? (
                    <div className="mt-1">
                      <p className="text-[11px] font-bold text-chilli">{it.breaks_rules[0]}</p>
                      {onAdjust && (
                        <button className="btn btn-primary btn-sm mt-1" onClick={() => onAdjust(it.dish_id, "safe")}>
                          Swap for a safe one
                        </button>
                      )}
                    </div>
                  ) : onAdjust && (
                    <p className="mt-0.5 flex gap-1">
                      {(
                        [
                          ["cheaper", "₹↓"],
                          ["faster", "⏱↓"],
                          ["milder", "🌶↓"],
                        ] as const
                      ).map(([g, label]) => (
                        <button key={g} title={`Swap for something ${g}`} className="rounded border border-ink/40 bg-white px-1 text-[10px] font-bold hover:bg-lime" onClick={() => onAdjust(it.dish_id, g)}>
                          {label}
                        </button>
                      ))}
                    </p>
                  )}
                </div>
                <span className="font-mono text-sm font-bold">₹{it.line_total}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      {!empty && (
        <div className="mt-4 w-full space-y-2">
          <div className="flex items-end justify-between">
            <span className="text-sm font-semibold text-ink-2">
              {cart!.item_count} item{cart!.item_count > 1 ? "s" : ""} · ~{cart!.eta_minutes} min
            </span>
            <span className="display text-3xl font-extrabold">₹{cart!.total}</span>
          </div>
          {cart!.warnings.map((w) => (
            <p key={w} className="rounded-lg border-2 border-ink bg-haldi/60 px-2 py-1 text-xs font-semibold">
              ⚠ {w}
            </p>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            {onClear && (
              <button className="text-xs font-bold underline" onClick={onClear}>
                {t("emptyCart")}
              </button>
            )}
            <SaveCartButton />
          </div>
        </div>
      )}
    </div>
  );
}

export function LimitChips({ diet, allergens, maxTotal, budget, maxEtaMinutes, maxSpice, minSpice }: { diet: string; allergens: string[]; maxTotal?: number; budget?: number; maxEtaMinutes?: number; maxSpice?: number; minSpice?: number }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className="chip bg-lime">{diet === "nonveg" ? "🍗 non-veg" : diet === "jain" ? "🙏 Jain" : diet === "eggetarian" ? "🥚 eggetarian" : "🌿 veg"}</span>
      {allergens.map((a) => (
        <span key={a} className="chip bg-chilli text-white">
          no {a.replace("_", " ")}
        </span>
      ))}
      {maxTotal ? <span className="chip bg-haldi">≤ ₹{maxTotal}</span> : budget ? <span className="chip">budget ₹{budget}</span> : null}
      {maxEtaMinutes ? <span className="chip bg-sky">≤ {maxEtaMinutes} min</span> : null}
      {maxSpice != null ? <span className="chip bg-white">spice ≤ {maxSpice}/5</span> : null}
      {minSpice != null && minSpice > 1 ? <span className="chip bg-white">spice ≥ {minSpice}/5</span> : null}
    </div>
  );
}

export function PreviewCard({ p, yesesNeeded, onYes, onChange, onAgain, live }: { p: Preview; yesesNeeded: number; onYes: () => void; onChange: () => void; onAgain?: () => void; live: boolean }) {
  const t = useT();
  const high = p.required_acknowledgements.includes("HIGH_VALUE");
  const over = p.required_acknowledgements.includes("OVER_BUDGET");
  // A preview lasts 10 minutes, so the price and cart can't drift: count it down, and once it's
  // gone, offer a fresh preview instead of a Yes that the server would refuse.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);
  const left = timeLeft(p.expires_at, now);
  return (
    <div className="sticker max-w-md overflow-hidden bg-white animate-pop">
      <div className="flex items-center justify-between border-b-[2.5px] border-ink bg-lime px-4 py-2">
        <span className="display font-extrabold">{t("preview")}</span>
        <span className="font-mono text-[11px]">{p.confirmation_id.slice(0, 12)}…</span>
      </div>
      <div className="space-y-1 px-4 py-3 text-sm">
        <p className="font-bold">{p.restaurant.name}</p>
        {p.items.map((i) => (
          <div key={i.name} className="flex justify-between">
            <span>
              {i.quantity} × <span translate="no">{i.name}</span>
            </span>
            <span className="font-mono">₹{i.line_total}</span>
          </div>
        ))}
        <div className="mt-2 flex items-end justify-between border-t-2 border-dashed border-ink/30 pt-2">
          <span className="text-ink-2">
            ~{p.eta_minutes} min → {p.deliver_to}
          </span>
          <span className="display text-2xl font-extrabold">₹{p.total.toLocaleString("en-IN")}</span>
        </div>
        {p.repeat_of && (
          <p role="note" className="rounded-lg border-2 border-haldi bg-haldi/20 px-2 py-1 text-xs font-bold">
            You ordered exactly this {p.repeat_of.minutes_ago} min ago. Is this a second order?
          </p>
        )}
        {!p.repeat_of && p.compared_to_last && (
          <p className="text-xs text-ink-2">
            <span className={p.compared_to_last.difference < 0 ? "font-bold" : ""}>{p.compared_to_last.line.charAt(0).toUpperCase() + p.compared_to_last.line.slice(1)}</span>
          </p>
        )}
        {p.cross_contact_note && <p className="text-[11px] text-ink-2">⚠ {p.cross_contact_note}</p>}
        {p.checks_passed?.length ? (
          <details className="rounded-lg border-2 border-ink/20 px-2 py-1 text-xs">
            <summary className="cursor-pointer font-bold">✓ {p.checks_passed.length} {t("checksPassed")}</summary>
            <ul className="mt-1 space-y-0.5 text-ink-2">
              {p.checks_passed.map((c) => (
                <li key={c}>✓ {c}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {high && <p className="rounded-lg border-2 border-ink bg-haldi px-2 py-1 text-xs font-bold">Above ₹2,000: you&apos;ll confirm twice. 👀</p>}
        {over && <p className="rounded-lg border-2 border-ink bg-haldi/60 px-2 py-1 text-xs font-bold">Over your ₹{p.budget} budget.</p>}
      </div>
      {live && !left.expired && (
        <div className="border-t-[2.5px] border-ink bg-paper-2 px-4 py-3">
          <div className="flex gap-2">
            <button className="btn btn-primary btn-sm flex-1" onClick={onYes}>
              {yesesNeeded > 1 ? `Yes, ₹${p.total.toLocaleString("en-IN")} is fine` : t("placeIt")}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={onChange}>
              {t("change")}
            </button>
          </div>
          <p className={`mt-1.5 text-center text-[11px] font-semibold ${left.urgent ? "text-chilli" : "text-muted"}`} aria-live={left.urgent ? "polite" : "off"}>
            {t("holdsFor")} {left.label}
          </p>
        </div>
      )}
      {live && left.expired && (
        <div className="flex items-center justify-between gap-2 border-t-[2.5px] border-ink bg-paper-2 px-4 py-3 text-sm">
          <span className="text-ink-2">This preview expired, so nothing can be placed from it.</span>
          {onAgain && (
            <button className="btn btn-primary btn-sm" onClick={onAgain}>
              Preview again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export type ToolTrace = { id: string; name: string; input: unknown; ok?: boolean; result?: unknown; ms?: number; guarded?: string };

const TOOL_LABEL: Record<string, string> = {
  search_restaurants: "🔎 search",
  get_menu: "📜 menu",
  add_to_cart: "🥡 cart",
  view_cart: "👀 cart",
  preview_order: "🧾 preview",
  place_order: "✅ place",
  track_order: "🛵 track",
  cancel_order: "✋ cancel",
};

function summarise(t: ToolTrace): string {
  const i = (t.input ?? {}) as Record<string, unknown>;
  const r = (t.result ?? {}) as Record<string, unknown>;
  if (t.ok === false) return String(r.message ?? r.error ?? "refused");
  switch (t.name) {
    case "search_restaurants":
      return `${i.query ? `"${i.query}"` : "all"} → ${r.count ?? "…"} restaurants`;
    case "get_menu":
      return `${i.restaurant_id} → ${(r.dishes as unknown[] | undefined)?.length ?? "…"} safe dishes`;
    case "add_to_cart":
      return `${i.mode === "set" ? "set" : "add"} ${i.dish_id} ×${i.quantity ?? 1} → ₹${r.total ?? "…"}`;
    case "preview_order":
      return `₹${r.total ?? "…"} · ${r.confirmation_id ? "id issued" : ""}`;
    case "place_order":
      return `${r.order_id ?? ""}`;
    default:
      return r.status ? String(r.status) : t.ok === undefined ? "…" : "ok";
  }
}

export function ToolChip({ t }: { t: ToolTrace }) {
  const [open, setOpen] = useState(false);
  const state = t.ok === undefined ? "bg-white" : t.ok ? "bg-lime/50" : "bg-chilli/15";
  return (
    <div className="min-w-0 max-w-full text-xs">
      <button onClick={() => setOpen(!open)} className={`chip ${state} max-w-full gap-1.5 overflow-hidden font-mono font-normal`} title="Show the tool call">
        <b className="shrink-0 font-sans">{TOOL_LABEL[t.name] ?? t.name}</b>
        <span className="min-w-0 truncate">{summarise(t)}</span>
        {t.guarded && <span className="shrink-0 rounded bg-ink px-1 text-[10px] text-lime">🛡 {t.guarded}</span>}
        {t.ms != null && <span className="shrink-0 opacity-75">{t.ms}ms</span>}
        {t.ok === undefined && <span className="animate-blink">▍</span>}
      </button>
      {open && (
        <pre className="code-block mt-1 max-h-64 overflow-auto text-[11px]" tabIndex={0} role="region" aria-label="Tool call details">
          {`→ ${t.name}(${JSON.stringify(t.input, null, 1)})\n\n← ${JSON.stringify(t.result, null, 1)?.slice(0, 3000) ?? "…"}`}
        </pre>
      )}
    </div>
  );
}

/** Genie's reply text: **bold** is rendered, other markdown characters are left out of the way. */
export function ReplyText({ text }: { text: string }) {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</>;
}

const plain = (text: string) => text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/[*_`#]/g, "");

/** Copy and read-aloud for one finished reply. */
export function ReplyActions({ text, address, onRate }: { text: string; address?: string; onRate?: (helpful: boolean, note?: string) => Promise<boolean> }) {
  const [copied, setCopied] = useState(false);
  const [rated, setRated] = useState<null | "up" | "down" | "asking">(null);
  const [note, setNote] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;
  return (
    <div className="mt-1 flex gap-1 pl-1 text-[11px] font-semibold text-muted">
      <button
        type="button"
        className="rounded-full px-2 py-0.5 hover:bg-ink/5"
        onClick={async () => {
          await navigator.clipboard?.writeText(plain(text)).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        aria-label="Copy this reply"
      >
        {copied ? "Copied ✓" : "Copy"}
      </button>
      {typeof navigator !== "undefined" && "share" in navigator && (
        <button
          type="button"
          className="rounded-full px-2 py-0.5 hover:bg-ink/5"
          onClick={() => navigator.share({ text: plain(text) }).catch(() => {})}
          aria-label="Share this reply"
        >
          Share
        </button>
      )}
      {canSpeak && (
        <button
          type="button"
          className="rounded-full px-2 py-0.5 hover:bg-ink/5"
          onClick={() => {
            window.speechSynthesis.cancel();
            if (speaking) return setSpeaking(false);
            const u = utteranceFor(text, address);
            u.onend = () => setSpeaking(false);
            window.speechSynthesis.speak(u);
            setSpeaking(true);
          }}
          aria-label={speaking ? "Stop reading" : "Read aloud: this reply"}
        >
          {speaking ? "■ Stop" : "🔊 Read aloud"}
        </button>
      )}
      {onRate && rated === null && (
        <>
          <button type="button" className="rounded-full px-2 py-0.5 hover:bg-ink/5" aria-label="This reply helped" onClick={async () => (await onRate(true)) && setRated("up")}>
            👍
          </button>
          <button type="button" className="rounded-full px-2 py-0.5 hover:bg-ink/5" aria-label="This reply didn't help" onClick={() => setRated("asking")}>
            👎
          </button>
        </>
      )}
      {rated === "asking" && (
        <form
          className="flex items-center gap-1"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onRate!(false, note)) setRated("down");
          }}
        >
          <input
            className="w-48 rounded-full border border-ink/30 bg-white px-2 py-0.5 font-normal text-ink"
            placeholder="What went wrong? (optional)"
            aria-label="What went wrong? (optional)"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            autoFocus
          />
          <button className="rounded-full bg-ink px-2 py-0.5 text-paper">Send</button>
        </form>
      )}
      {(rated === "up" || rated === "down") && <span className="px-2 py-0.5">Thanks{rated === "down" ? ": this becomes a test case" : ""} ✓</span>}
    </div>
  );
}
