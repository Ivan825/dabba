import { SCRIPT_LANG } from "./indic-scripts";
/**
 * What Genie says out loud. Read-aloud is for a kitchen or a car, where others can hear, so
 * the delivery address is never spoken: it becomes "your saved address". Markdown is dropped.
 */
export function forSpeech(text: string, address?: string): string {
  let t = text.replace(/\*\*(.+?)\*\*/g, "$1").replace(/[*_`#]/g, "");
  if (address?.trim()) {
    const esc = address.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(esc, "gi"), "your saved address");
  }
  // Pincodes and house numbers in a "deliver to …" phrase are dropped too.
  t = t.replace(/\b(deliver(?:ing|ed)? to|to)\s+(?!your saved address)[^.\n]*\b\d{6}\b[^.\n]*/gi, "$1 your saved address");
  return t;
}

/** The language to speak or listen in, from the script the text is written in. Latin text (English, Hinglish) is en-IN. */
export function speechLang(text: string): string {
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  const [lang, n] = SCRIPT_LANG.map(([re, l]) => [l, count(new RegExp(re.source, "g"))] as const).sort((a, b) => b[1] - a[1])[0];
  // Mostly English with a dish name in another script is still English.
  return n >= 2 && n > count(/[A-Za-z]/g) ? lang : "en-IN";
}

/** An utterance in the text's language, with an installed voice for it if the browser has one. */
export function utteranceFor(text: string, address?: string): SpeechSynthesisUtterance {
  const lang = speechLang(text);
  const u = new SpeechSynthesisUtterance(forSpeech(text, address));
  const voices = typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : [];
  const pref = voicePreference();
  // The chosen voice is used when it speaks the reply's language (a Hindi reply still gets a Hindi voice).
  const chosen = pref.voice ? voices.find((v) => v.name === pref.voice && v.lang.slice(0, 2) === lang.slice(0, 2)) : undefined;
  const voice = chosen ?? voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(lang.slice(0, 2)));
  u.lang = voice ? voice.lang : lang;
  if (voice) u.voice = voice;
  u.rate = pref.rate;
  return u;
}

export const VOICE_KEY = "dabba:voice";

/** The person's chosen voice and speed, kept in this browser. */
export function voicePreference(): { voice?: string; rate: number } {
  try {
    const p = JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(VOICE_KEY)) || "{}");
    const rate = Number(p.rate);
    return { voice: typeof p.voice === "string" ? p.voice : undefined, rate: rate >= 0.6 && rate <= 1.6 ? rate : 1 };
  } catch {
    return { rate: 1 };
  }
}
