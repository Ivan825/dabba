"use client";
import { usePathname } from "next/navigation";

/**
 * The page's backdrop: a hand-drawn doodle wallpaper of Mumbai's dabba world (tiffin carriers,
 * dabbawalas, the local train, cycles, cutting chai, painted dabba codes and street phrases) in
 * faint ink, and a few dabbawalas running and cycling across behind the content. Pure decoration:
 * aria-hidden, no pointer events, still for reduced motion, and off inside the embeddable menu.
 */

/** One tile of the wallpaper; repeats across the page. Strokes use currentColor (ink, or paper in dark mode). */
function Doodles() {
  const s = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const phrase = { fill: "currentColor", fontFamily: "var(--font-display), system-ui, sans-serif", fontWeight: 800, fontSize: 15 };
  return (
    <g>
      {/* tiffin carrier */}
      <g transform="translate(34 40)" {...s}>
        <path d="M6 12 V4 Q24 -10 42 4 V12" />
        <rect x="0" y="12" width="48" height="14" rx="5" fill="var(--color-haldi)" fillOpacity="0.5" />
        <rect x="0" y="28" width="48" height="14" rx="5" />
        <rect x="0" y="44" width="48" height="14" rx="5" fill="var(--color-haldi)" fillOpacity="0.5" />
        <path d="M-3 19 h-5 M51 19 h5 M-3 51 h-5 M51 51 h5" />
      </g>
      <text x="108" y="44" transform="rotate(-7 108 44)" {...phrase}>dabba on the way!</text>

      {/* bicycle */}
      <g transform="translate(300 92)" {...s}>
        <circle cx="0" cy="0" r="17" />
        <circle cx="56" cy="0" r="17" />
        <path d="M0 0 L20 -26 L44 -26 L56 0 M20 -26 L28 0 L0 0 M44 -26 L40 -36 M14 -32 h12 M28 0 L44 -26" />
        <rect x="-6" y="-44" width="26" height="14" rx="3" fill="var(--color-lime)" fillOpacity="0.45" />
      </g>

      {/* cutting chai with steam */}
      <g transform="translate(372 176)" {...s}>
        <path d="M0 0 L26 0 L22 36 L4 36 Z" fill="var(--color-haldi)" fillOpacity="0.35" />
        <path d="M2 10 H24" />
        <path d="M7 -6 q5 -6 0 -12 q-5 -6 0 -12 M17 -6 q5 -6 0 -12 q-5 -6 0 -12" />
      </g>
      <text x="300" y="240" transform="rotate(5 300 240)" {...phrase}>cutting chai?</text>

      {/* Mumbai local train */}
      <g transform="translate(26 168)" {...s}>
        <rect x="0" y="0" width="132" height="46" rx="8" fill="var(--color-chilli)" fillOpacity="0.18" />
        <path d="M0 14 H132" />
        <rect x="10" y="20" width="18" height="14" rx="2" />
        <rect x="36" y="20" width="18" height="14" rx="2" />
        <rect x="62" y="18" width="16" height="28" rx="2" />
        <rect x="86" y="20" width="18" height="14" rx="2" />
        <rect x="110" y="20" width="14" height="14" rx="2" />
        <circle cx="22" cy="52" r="6" />
        <circle cx="110" cy="52" r="6" />
        <path d="M-10 60 H150" strokeDasharray="10 7" />
      </g>
      <text x="40" y="160" {...phrase} fontSize="12">CSMT → ANDHERI</text>

      {/* green chilli */}
      <g transform="translate(206 168)" {...s}>
        <path d="M0 6 C18 8 38 24 50 48 C30 40 10 26 0 6 Z" fill="var(--color-lime)" fillOpacity="0.4" />
        <path d="M0 6 C-4 0 -2 -6 4 -8" />
      </g>

      {/* running dabbawala doodle with a crate of tiffins */}
      <g transform="translate(232 282)" {...s}>
        <rect x="-16" y="-20" width="44" height="12" rx="2" />
        <path d="M-10 -20 v-6 M0 -20 v-6 M10 -20 v-6 M20 -20 v-6" />
        <path d="M0 -8 h12 l-2 -6 h-8 z" fill="currentColor" fillOpacity="0.2" />
        <circle cx="6" cy="2" r="7" />
        <path d="M6 9 L4 34 M4 16 L-10 26 M5 16 L20 10 M4 34 L-8 52 M4 34 L18 50" />
      </g>
      <text x="268" y="300" transform="rotate(-4 268 300)" {...phrase}>haan bhai, 2 min!</text>

      {/* samosa */}
      <g transform="translate(372 330)" {...s}>
        <path d="M0 40 L24 0 L48 40 Z" fill="var(--color-haldi)" fillOpacity="0.45" />
        <path d="M14 40 L24 16 L34 40" />
      </g>

      {/* painted dabba code */}
      <g transform="translate(40 300)">
        <rect x="0" y="0" width="118" height="30" rx="6" fill="currentColor" fillOpacity="0.12" />
        <text x="10" y="21" {...phrase} fontFamily="ui-monospace, monospace" fontSize="15">BEN·R073·9GL</text>
      </g>

      {/* rupee coin, sparkles */}
      <g transform="translate(184 378)" {...s}>
        <circle cx="0" cy="0" r="15" fill="var(--color-haldi)" fillOpacity="0.4" />
        <text x="-5" y="6" {...phrase} fontSize="16" stroke="none">₹</text>
      </g>
      <g {...s}>
        <path d="M168 110 v14 M161 117 h14" />
        <path d="M420 34 v10 M415 39 h10" />
        <path d="M132 250 v10 M127 255 h10" />
        <path d="M330 420 v12 M324 426 h12" />
      </g>
      <text x="22" y="412" transform="rotate(-3 22 412)" {...phrase}>ek plate aur?</text>
      <text x="236" y="430" transform="rotate(4 236 430)" {...phrase} fontSize="13">no peanuts, pakka</text>
    </g>
  );
}

/** A tiffin: stacked tins with a lid, clip and handle. */
function Tiffin({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M3 0 Q8 -7 13 0" fill="none" />
      <rect x="0" y="0" width="16" height="5" rx="2" fill={color} />
      <rect x="1" y="5" width="14" height="5" rx="1.5" fill="#e8e1d4" />
      <rect x="1" y="10" width="14" height="5" rx="1.5" fill="#d9d1c2" />
      <path d="M-1 7 h18" strokeWidth="1.2" />
    </g>
  );
}

/** A dabbawala in white kurta-pajama and Gandhi topi, running with a wooden crate of tiffins on the head. */
function Runner() {
  return (
    <svg viewBox="-20 -24 120 150" width="96" height="120" className="overflow-visible">
      <g stroke="#16120f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {/* speed lines */}
        <path d="M-16 40 h14 M-12 52 h12 M-18 64 h16" strokeWidth="1.4" opacity="0.6" fill="none" />
        {/* wooden crate with tiffins */}
        <rect x="8" y="-2" width="74" height="14" rx="2" fill="#b07a46" />
        <path d="M8 5 h74 M26 -2 v14 M45 -2 v14 M64 -2 v14" strokeWidth="1.2" fill="none" />
        <Tiffin x={11} y={-19} color="var(--color-haldi)" />
        <Tiffin x={30} y={-19} color="var(--color-lime)" />
        <Tiffin x={49} y={-19} color="var(--color-chilli)" />
        <Tiffin x={66} y={-19} color="var(--color-sky)" />
        {/* hands up steadying the crate */}
        <g className="runner-arm-a">
          <path d="M34 46 L22 26 L24 12" fill="none" strokeWidth="5" stroke="#fffdf7" />
          <path d="M34 46 L22 26 L24 12" fill="none" />
          <circle cx="24" cy="11" r="3" fill="#c98b5b" />
        </g>
        {/* Gandhi topi, face, mustache */}
        <path d="M33 17 h24 l-3 -5 h-18 z" fill="#fffdf7" />
        <path d="M33 17 h24" strokeWidth="2.6" />
        <circle cx="45" cy="26" r="9" fill="#c98b5b" />
        <circle cx="48" cy="24" r="1" fill="#16120f" />
        <path d="M44 29 q3 2 7 0" fill="none" strokeWidth="2" />
        <path d="M37 25 q-2 2 0 4" fill="none" />
        {/* kurta with collar, buttons and a gamcha over the shoulder */}
        <path d="M33 37 q12 -4 24 0 l5 34 h-34 z" fill="#fffdf7" />
        <path d="M42 36 l3 5 l3 -5" fill="none" />
        <circle cx="45" cy="47" r="1" fill="#16120f" />
        <circle cx="45" cy="54" r="1" fill="#16120f" />
        <path d="M35 38 q-2 14 4 26 l5 -1 q-4 -12 -3 -25 z" fill="#e2463a" fillOpacity="0.85" />
        <g className="runner-arm-b">
          <path d="M56 46 L68 28 L66 12" fill="none" strokeWidth="5" stroke="#fffdf7" />
          <path d="M56 46 L68 28 L66 12" fill="none" />
          <circle cx="66" cy="11" r="3" fill="#c98b5b" />
        </g>
        {/* pajama legs and sandals */}
        <g className="runner-leg-a">
          <path d="M40 70 L33 98" strokeWidth="7" stroke="#fffdf7" fill="none" />
          <path d="M37 70 L30 98 M43 71 L36 98" fill="none" />
          <path d="M28 100 h12" strokeWidth="3" />
        </g>
        <g className="runner-leg-b">
          <path d="M50 70 L58 97" strokeWidth="7" stroke="#fffdf7" fill="none" />
          <path d="M47 71 L55 98 M53 70 L61 97" fill="none" />
          <path d="M54 99 h12" strokeWidth="3" />
        </g>
      </g>
    </svg>
  );
}

/** A dabbawala cycling: tiffins hang from the handlebar and ride in a crate on the carrier; wheels and pedals turn. */
function Cyclist() {
  const spokes = (cx: number, cy: number) => (
    <g className="wheel" style={{ transformOrigin: `${cx}px ${cy}px` }}>
      <circle cx={cx} cy={cy} r="19" fill="none" strokeWidth="3" />
      <circle cx={cx} cy={cy} r="2.5" fill="#16120f" />
      {[0, 30, 60, 90, 120, 150].map((a) => {
        const r = (a * Math.PI) / 180;
        return <path key={a} d={`M${cx - 18 * Math.cos(r)} ${cy - 18 * Math.sin(r)} L${cx + 18 * Math.cos(r)} ${cy + 18 * Math.sin(r)}`} strokeWidth="0.9" />;
      })}
    </g>
  );
  return (
    <svg viewBox="-6 -20 150 120" width="140" height="112" className="overflow-visible">
      <g stroke="#16120f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {spokes(24, 78)}
        {spokes(112, 78)}
        {/* frame, fork, chainring, chain */}
        <path d="M24 78 L54 48 L94 48 L112 78 M54 48 L64 78 L24 78 M94 48 L88 30 M64 78 L94 48" strokeWidth="2.6" />
        <circle cx="64" cy="78" r="6" />
        <path d="M24 72 L64 72 M24 84 L64 84" strokeWidth="0.9" strokeDasharray="2 2" />
        <g className="wheel" style={{ transformOrigin: "64px 78px" }}>
          <path d="M64 78 L72 88 M64 78 L56 68" strokeWidth="2.2" />
          <path d="M69 88 h7 M53 68 h7" strokeWidth="3" />
        </g>
        {/* handlebar with tiffins hanging */}
        <path d="M82 30 q6 -4 14 0" strokeWidth="2.6" />
        <path d="M90 31 v8 M98 31 v10" strokeWidth="1.2" />
        <Tiffin x={83} y={39} color="var(--color-haldi)" />
        <Tiffin x={95} y={41} color="var(--color-sky)" />
        {/* carrier crate with tiffins */}
        <path d="M20 50 L54 50" strokeWidth="2.4" />
        <rect x="6" y="38" width="40" height="12" rx="2" fill="#b07a46" />
        <path d="M19 38 v12 M32 38 v12" strokeWidth="1.1" />
        <Tiffin x={9} y={22} color="var(--color-lime)" />
        <Tiffin x={27} y={22} color="var(--color-chilli)" />
        {/* saddle and rider: topi, face, mustache, kurta, legs on the pedals */}
        <path d="M48 44 h14" strokeWidth="3.5" />
        <path d="M60 -2 h18 l-2 -5 h-14 z" fill="#fffdf7" />
        <path d="M60 -2 h18" strokeWidth="2.4" />
        <circle cx="70" cy="7" r="8" fill="#c98b5b" />
        <path d="M70 10 q3 2 6 0" strokeWidth="2" />
        <circle cx="73" cy="5" r="0.9" fill="#16120f" />
        <path d="M60 16 q10 -3 18 2 l-6 26 h-16 z" fill="#fffdf7" />
        <path d="M74 22 L86 30" strokeWidth="5" stroke="#fffdf7" />
        <path d="M74 22 L86 30" />
        <path d="M60 42 L70 60 L72 88" strokeWidth="6" stroke="#fffdf7" />
        <path d="M60 42 L70 60 L72 88" />
      </g>
    </svg>
  );
}

const LANES = [
  { top: "24%", kind: "runner", dur: 46, delay: -8, dir: 1 },
  { top: "61%", kind: "cyclist", dur: 34, delay: -20, dir: -1 },
  { top: "86%", kind: "runner", dur: 52, delay: -36, dir: 1 },
] as const;

export function StickerBackdrop() {
  const path = usePathname();
  if (path?.startsWith("/embed")) return null;
  return (
    <div aria-hidden="true" className="sticker-backdrop pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <svg className="doodle-wall absolute inset-0 h-full w-full">
        <defs>
          <pattern id="dabba-doodles" width="460" height="460" patternUnits="userSpaceOnUse" patternTransform="rotate(-8)">
            <Doodles />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#dabba-doodles)" />
      </svg>
      {LANES.map((l, i) => (
        <div key={i} className={`runner-lane ${i === 1 ? "" : "hidden sm:block"}`} style={{ top: l.top, animationDuration: `${l.dur}s`, animationDelay: `${l.delay}s`, animationDirection: l.dir === 1 ? "normal" : "reverse" }}>
          <div style={{ transform: l.dir === 1 ? undefined : "scaleX(-1)" }} className="runner-bob">
            {l.kind === "runner" ? <Runner /> : <Cyclist />}
          </div>
        </div>
      ))}
    </div>
  );
}
