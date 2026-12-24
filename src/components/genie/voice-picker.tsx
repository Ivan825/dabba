"use client";
import { useEffect, useState } from "react";
import { VOICE_KEY, voicePreference } from "@/lib/speech";

/** Choose the read-aloud voice and speed; kept in this browser. */
export function VoicePicker() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [pref, setPref] = useState(voicePreference);
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setVoices(window.speechSynthesis.getVoices().filter((v) => /^(en|hi|bn|ta|te|mr|kn|ml|gu|pa)/.test(v.lang)));
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, []);
  function save(next: typeof pref) {
    setPref(next);
    localStorage.setItem(VOICE_KEY, JSON.stringify(next));
  }
  if (!voices.length) return null;
  return (
    <span className="flex items-center gap-1">
      <label className="sr-only" htmlFor="voice">
        Voice
      </label>
      <select id="voice" className="max-w-[9rem] rounded border border-ink/20 bg-transparent text-[11px]" value={pref.voice ?? ""} onChange={(e) => save({ ...pref, voice: e.target.value || undefined })}>
        <option value="">Voice: automatic</option>
        {voices.map((v) => (
          <option key={v.name} value={v.name}>
            {v.name} ({v.lang})
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="voice-rate">
        Speed
      </label>
      <select id="voice-rate" className="rounded border border-ink/20 bg-transparent text-[11px]" value={String(pref.rate)} onChange={(e) => save({ ...pref, rate: Number(e.target.value) })}>
        {[0.8, 1, 1.2, 1.4].map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
    </span>
  );
}
