/**
 * Genie, Twiggy's mascot: a Gen-Z Mumbai dabbawala. White Gandhi topi, kurta, lime
 * headphones, chunky sneakers, and a steel tiffin stack. Drawn by hand as SVG for this
 * project. Moods follow what the agent is doing.
 */
export type Mood = "happy" | "thinking" | "stop" | "party" | "sleepy";

const INK = "#16120f";
const SKIN = "#c98b5e";
const WHITE = "#fffdf8";
const LIME = "#c6ff3d";
const STEEL = "#d9dee3";
const STEEL_DARK = "#aeb6bf";
const CHILLI = "#e8412c";
const HALDI = "#ffc83d";

export function GenieMascot({ mood = "happy", size = 200, animated = true, className = "" }: { mood?: Mood; size?: number; animated?: boolean; className?: string }) {
  const waving = mood === "happy" || mood === "party";
  return (
    <svg
      viewBox="0 0 220 250"
      width={size}
      height={(size * 250) / 220}
      className={`${animated ? "animate-bob" : ""} ${className}`}
      role="img"
      aria-label={`Genie the dabbawala, ${mood}`}
    >
      {/* ground shadow */}
      <ellipse cx="108" cy="242" rx="58" ry="6" fill={INK} opacity="0.14" />

      {/* party confetti */}
      {mood === "party" && (
        <g strokeWidth="2" stroke={INK}>
          <rect x="18" y="20" width="10" height="6" fill={LIME} transform="rotate(-20 23 23)" />
          <rect x="182" y="34" width="10" height="6" fill={CHILLI} transform="rotate(25 187 37)" />
          <rect x="34" y="150" width="9" height="6" fill={HALDI} transform="rotate(40 38 153)" />
          <circle cx="196" cy="120" r="4" fill={LIME} />
          <circle cx="12" cy="92" r="4" fill={CHILLI} />
          <rect x="160" y="8" width="9" height="6" fill={HALDI} transform="rotate(-35 164 11)" />
        </g>
      )}

      {/* legs: pyjama + sneakers */}
      <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
        <rect x="80" y="198" width="18" height="28" rx="6" fill={WHITE} />
        <rect x="114" y="198" width="18" height="28" rx="6" fill={WHITE} />
        <path d="M70 226 q0 -9 12 -9 h18 q6 0 6 9 v4 h-36 z" fill={LIME} />
        <path d="M108 226 q0 -9 12 -9 h18 q8 0 8 9 v4 h-38 z" fill={LIME} />
        <path d="M69 230 h38 v5 h-38 z M107 230 h40 v5 h-40 z" fill={WHITE} />
      </g>
      <path d="M78 222 l8 -4 M118 222 l8 -4" stroke={INK} strokeWidth="2.5" strokeLinecap="round" />

      {/* left arm (viewer's left): waves, or holds up a palm to stop */}
      <g
        style={{ transformOrigin: "70px 136px" }}
        className={animated && waving ? "animate-wave" : ""}
        transform={mood === "stop" ? "rotate(-8 70 136)" : undefined}
      >
        <path d="M70 136 Q48 118 40 92" stroke={INK} strokeWidth="19" strokeLinecap="round" fill="none" />
        <path d="M70 136 Q48 118 40 92" stroke={WHITE} strokeWidth="12" strokeLinecap="round" fill="none" />
        {mood === "stop" ? (
          <g stroke={INK} strokeWidth="3" fill={SKIN}>
            <rect x="26" y="66" width="26" height="28" rx="9" />
            <path d="M31 70 v-9 M37 68 v-11 M43 68 v-10 M49 71 v-7" strokeLinecap="round" strokeWidth="5" stroke={INK} />
            <path d="M31 70 v-9 M37 68 v-11 M43 68 v-10 M49 71 v-7" strokeLinecap="round" strokeWidth="2.4" stroke={SKIN} />
          </g>
        ) : (
          <circle cx="39" cy="88" r="10" fill={SKIN} stroke={INK} strokeWidth="3" />
        )}
      </g>

      {/* body: kurta */}
      <path d="M66 126 Q108 112 150 126 L162 200 Q108 212 54 200 Z" fill={WHITE} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M108 124 V166" stroke={INK} strokeWidth="2.5" />
      <circle cx="113" cy="136" r="2.4" fill={INK} />
      <circle cx="113" cy="149" r="2.4" fill={INK} />
      {/* Twiggy badge */}
      <g transform="translate(76 150) rotate(-8)">
        <rect x="0" y="0" width="22" height="16" rx="4" fill={CHILLI} stroke={INK} strokeWidth="2.5" />
        <text x="11" y="12.5" textAnchor="middle" fontSize="11" fontWeight="800" fill={WHITE} fontFamily="ui-sans-serif, system-ui">T</text>
      </g>

      {/* right arm + tiffin stack */}
      <path d="M146 136 Q164 156 166 176" stroke={INK} strokeWidth="19" strokeLinecap="round" fill="none" />
      <path d="M146 136 Q164 156 166 176" stroke={WHITE} strokeWidth="12" strokeLinecap="round" fill="none" />
      <g stroke={INK} strokeWidth="3" strokeLinejoin="round">
        <path d="M168 140 Q184 116 200 140" fill="none" strokeWidth="4" />
        <rect x="162" y="140" width="44" height="18" rx="6" fill={STEEL} />
        <rect x="162" y="158" width="44" height="18" rx="6" fill={STEEL} />
        <rect x="162" y="176" width="44" height="18" rx="6" fill={STEEL} />
        <rect x="160" y="136" width="48" height="8" rx="4" fill={CHILLI} />
        <path d="M162 158 h44 M162 176 h44" stroke={STEEL_DARK} strokeWidth="2" />
        <rect x="166" y="145" width="12" height="8" rx="2" fill={HALDI} strokeWidth="2" />
        <rect x="166" y="163" width="12" height="8" rx="2" fill={LIME} strokeWidth="2" />
        <rect x="166" y="181" width="12" height="8" rx="2" fill={CHILLI} strokeWidth="2" />
      </g>
      <circle cx="166" cy="178" r="9.5" fill={SKIN} stroke={INK} strokeWidth="3" />
      {/* steam */}
      {mood !== "sleepy" && (
        <g stroke={INK} strokeWidth="2.5" strokeLinecap="round" fill="none" opacity="0.6">
          <path className={animated ? "animate-steam" : ""} d="M176 124 q-4 -6 0 -12 q4 -6 0 -12" />
          <path className={animated ? "animate-steam" : ""} style={{ animationDelay: "0.8s" }} d="M190 124 q-4 -6 0 -12 q4 -6 0 -12" />
        </g>
      )}

      {/* headphones round the neck */}
      <path d="M82 118 Q108 136 134 118" stroke={INK} strokeWidth="10" fill="none" strokeLinecap="round" />
      <path d="M82 118 Q108 136 134 118" stroke={LIME} strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="72" y="108" width="14" height="18" rx="6" fill={LIME} stroke={INK} strokeWidth="3" />
      <rect x="130" y="108" width="14" height="18" rx="6" fill={LIME} stroke={INK} strokeWidth="3" />

      {/* head */}
      <circle cx="68" cy="82" r="8" fill={SKIN} stroke={INK} strokeWidth="3" />
      <circle cx="148" cy="82" r="8" fill={SKIN} stroke={INK} strokeWidth="3" />
      <circle cx="108" cy="80" r="39" fill={SKIN} stroke={INK} strokeWidth="3.5" />
      <ellipse cx="86" cy="94" rx="7" ry="4" fill={CHILLI} opacity="0.28" />
      <ellipse cx="130" cy="94" rx="7" ry="4" fill={CHILLI} opacity="0.28" />

      {/* eyes and brows by mood */}
      {mood === "party" ? (
        <g stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none">
          <path d="M88 80 q6 -7 12 0" />
          <path d="M116 80 q6 -7 12 0" />
        </g>
      ) : mood === "sleepy" ? (
        <g stroke={INK} strokeWidth="3.5" strokeLinecap="round" fill="none">
          <path d="M88 80 q6 5 12 0" />
          <path d="M116 80 q6 5 12 0" />
        </g>
      ) : (
        <g>
          <ellipse cx="94" cy={mood === "thinking" ? 76 : 79} rx="5.2" ry="6.4" fill={INK} />
          <ellipse cx="122" cy={mood === "thinking" ? 76 : 79} rx="5.2" ry="6.4" fill={INK} />
          <circle cx={mood === "thinking" ? 96 : 95.6} cy={mood === "thinking" ? 73 : 76.5} r="1.8" fill={WHITE} />
          <circle cx={mood === "thinking" ? 124 : 123.6} cy={mood === "thinking" ? 73 : 76.5} r="1.8" fill={WHITE} />
        </g>
      )}
      <g stroke={INK} strokeWidth="3.2" strokeLinecap="round" fill="none">
        {mood === "stop" ? (
          <>
            <path d="M86 64 l14 4" />
            <path d="M130 64 l-14 4" />
          </>
        ) : mood === "thinking" ? (
          <>
            <path d="M86 64 q7 -6 14 -2" />
            <path d="M116 60 q7 -2 14 3" />
          </>
        ) : (
          <>
            <path d="M86 66 q7 -5 14 -1" />
            <path d="M116 65 q7 -4 14 1" />
          </>
        )}
      </g>

      {/* mustache — the most important part */}
      <path
        d="M86 99 Q93 91 108 96 Q123 91 130 99 Q124 104 116 101 Q110 100 108 102 Q106 100 100 101 Q92 104 86 99 Z"
        fill={INK}
      />
      {/* mouth */}
      {mood === "party" ? (
        <path d="M96 106 Q108 122 120 106 Z" fill={CHILLI} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      ) : mood === "stop" ? (
        <ellipse cx="108" cy="110" rx="5" ry="5.5" fill={INK} />
      ) : mood === "thinking" ? (
        <path d="M101 109 q7 -2 13 1" stroke={INK} strokeWidth="3" fill="none" strokeLinecap="round" />
      ) : (
        <path d="M97 106 Q108 116 119 106" stroke={INK} strokeWidth="3.2" fill="none" strokeLinecap="round" />
      )}

      {/* Gandhi topi */}
      <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
        <path d="M68 60 L76 30 Q108 18 140 30 L148 60 Q108 50 68 60 Z" fill={WHITE} />
        <path d="M76 30 Q108 44 140 30" fill="none" strokeWidth="2.5" />
        <path d="M68 60 Q108 50 148 60" fill="none" />
      </g>
      {/* sunglasses pushed up on the topi */}
      <g transform="translate(88 33) rotate(-4)" stroke={INK} strokeWidth="2.5">
        <rect x="0" y="0" width="15" height="9" rx="3" fill={INK} />
        <rect x="21" y="0" width="15" height="9" rx="3" fill={INK} />
        <path d="M15 4 h6" />
        <path d="M3 2 l4 0" stroke={LIME} strokeWidth="1.6" />
      </g>

      {/* thought / alert bubbles */}
      {mood === "thinking" && (
        <g>
          <circle cx="160" cy="40" r="4" fill={WHITE} stroke={INK} strokeWidth="2.5" />
          <circle cx="172" cy="26" r="6" fill={WHITE} stroke={INK} strokeWidth="2.5" />
          <rect x="176" y="2" width="40" height="22" rx="11" fill={WHITE} stroke={INK} strokeWidth="2.5" />
          <g fill={INK}>
            <circle cx="187" cy="13" r="2.4" className={animated ? "animate-blink" : ""} />
            <circle cx="196" cy="13" r="2.4" />
            <circle cx="205" cy="13" r="2.4" className={animated ? "animate-blink" : ""} style={{ animationDelay: "0.4s" }} />
          </g>
        </g>
      )}
      {mood === "stop" && (
        <g transform="translate(160 14)">
          <path d="M0 18 L18 0 L36 18 L18 36 Z" fill={CHILLI} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
          <text x="18" y="25" textAnchor="middle" fontSize="20" fontWeight="900" fill={WHITE} fontFamily="ui-sans-serif, system-ui">!</text>
        </g>
      )}
      {mood === "sleepy" && (
        <text x="160" y="40" fontSize="20" fontWeight="800" fill={INK} fontFamily="ui-sans-serif, system-ui">
          z<tspan fontSize="14" dy="-8">z</tspan>
        </text>
      )}
    </svg>
  );
}

/** A small round avatar of Genie's face for chat bubbles. */
export function GenieAvatar({ size = 36, mood = "happy" }: { size?: number; mood?: Mood }) {
  return (
    <div
      className="shrink-0 rounded-full border-[2.5px] border-ink bg-haldi overflow-hidden shadow-[2px_2px_0_0_#16120f]"
      style={{ width: size, height: size }}
    >
      <svg viewBox="58 14 100 100" width={size} height={size} aria-hidden>
        <GenieHeadOnly mood={mood} />
      </svg>
    </div>
  );
}

function GenieHeadOnly({ mood }: { mood: Mood }) {
  return (
    <g>
      <circle cx="108" cy="80" r="39" fill={SKIN} stroke={INK} strokeWidth="3.5" />
      <ellipse cx="94" cy="79" rx="5.2" ry="6.4" fill={INK} />
      <ellipse cx="122" cy="79" rx="5.2" ry="6.4" fill={INK} />
      <circle cx="95.6" cy="76.5" r="1.8" fill={WHITE} />
      <circle cx="123.6" cy="76.5" r="1.8" fill={WHITE} />
      <path d="M86 99 Q93 91 108 96 Q123 91 130 99 Q124 104 116 101 Q110 100 108 102 Q106 100 100 101 Q92 104 86 99 Z" fill={INK} />
      {mood === "stop" ? (
        <ellipse cx="108" cy="110" rx="5" ry="5.5" fill={INK} />
      ) : (
        <path d="M97 106 Q108 116 119 106" stroke={INK} strokeWidth="3.2" fill="none" strokeLinecap="round" />
      )}
      <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
        <path d="M68 60 L76 30 Q108 18 140 30 L148 60 Q108 50 68 60 Z" fill={WHITE} />
        <path d="M76 30 Q108 44 140 30" fill="none" strokeWidth="2.5" />
      </g>
    </g>
  );
}
