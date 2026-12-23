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
export function speechLang(text: string): "hi-IN" | "bn-IN" | "ta-IN" | "en-IN" {
  const count = (re: RegExp) => (text.match(re) ?? []).length;
  const scripts = [
    ["hi-IN", count(/[\u0900-\u097F]/g)],
    ["bn-IN", count(/[\u0980-\u09FF]/g)],
    ["ta-IN", count(/[\u0B80-\u0BFF]/g)],
  ] as const;
  const [lang, n] = [...scripts].sort((a, b) => b[1] - a[1])[0];
  // Mostly English with a dish name in Hindi is still English.
  return n >= 2 && n > count(/[A-Za-z]/g) ? lang : "en-IN";
}

/** An utterance in the text's language, with an installed voice for it if the browser has one. */
export function utteranceFor(text: string, address?: string): SpeechSynthesisUtterance {
  const lang = speechLang(text);
  const u = new SpeechSynthesisUtterance(forSpeech(text, address));
  const voices = typeof speechSynthesis !== "undefined" ? speechSynthesis.getVoices() : [];
  const voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(lang.slice(0, 2)));
  u.lang = voice ? voice.lang : lang;
  if (voice) u.voice = voice;
  return u;
}
