/**
 * "Arrive by 1:30 pm", "dinner before 8", "9 baje tak", "within an hour", "dedh ghante mein":
 * a deadline in words, turned into minutes from now (IST), so it becomes the same delivery-time
 * limit as "in 30 minutes" and every dish and the cart are held to it in code.
 *
 * A time without am/pm is read as the next time it comes round in the next 12 hours ("by 8" at
 * 7:30 pm is 8 pm). A deadline that has already passed today ("by 1 pm" at 7:30 pm) sets no limit;
 * it is reported as passed so the assistant asks instead of guessing.
 */
export type Deadline = { minutes: number; label: string; passed?: false } | { passed: true; label: string; minutes?: undefined };

const IST_MS = 5.5 * 3600_000;
const istMinutesOfDay = (now: Date) => {
  const ist = new Date(now.getTime() + IST_MS);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
};
const label = (mins: number) => {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};

const WORD_NUMBERS: Record<string, number> = { an: 1, a: 1, one: 1, ek: 1, two: 2, do: 2, three: 3, teen: 3 };

/** Durations: "within an hour", "in 1.5 hours", "half an hour", "dedh ghante mein", "2 ghante". */
function durationMinutes(t: string): { minutes: number; match: RegExp } | null {
  const rules: [RegExp, (m: RegExpMatchArray) => number][] = [
    [/\b(?:in|within|under|less than)\s+(?:an hour and a half|one and a half hours?|1\.5 hours?)\b|\bdedh ghant[ae]\b/, () => 90],
    [/\b(?:in|within|under|less than)\s+half an hour\b|\baadh[ae] ghant[ae]\b/, () => 30],
    [/\b(?:in|within|under|less than)\s+(an|a|one|two|three|\d(?:\.\d)?)\s+(?:hours?|hrs?)\b/, (m) => Math.round((WORD_NUMBERS[m[1]] ?? Number(m[1])) * 60)],
    [/\b(ek|do|teen|\d)\s+ghant[ae]\s*(?:mein|me|ke andar|tak)\b/, (m) => (WORD_NUMBERS[m[1]] ?? Number(m[1])) * 60],
  ];
  for (const [re, f] of rules) {
    const m = t.match(re);
    if (m) return { minutes: f(m), match: re };
  }
  return null;
}

/** Clock times: "by 1:30 pm", "before 8", "till 9 tonight", "by noon", "9 baje tak", "8:30 baje se pehle". */
function clockMinutes(t: string): { at: number; match: RegExp; explicit: boolean } | null {
  const rules: [RegExp, (m: RegExpMatchArray) => { h: number; min: number; ampm?: string } | null][] = [
    [/\b(?:by|before|till|until|latest by|no later than)\s+(noon|midday|midnight)\b/, (m) => ({ h: m[1] === "midnight" ? 24 : 12, min: 0, ampm: "x" })],
    [/\b(?:by|before|till|until|latest by|no later than)\s+(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|tonight|in the evening|at night)\b/, (m) => ({ h: Number(m[1]), min: Number(m[2] ?? 0), ampm: /^a/.test(m[3]) ? "am" : "pm" })],
    [/\b(?:by|before|till|until|latest by|no later than)\s+(\d{1,2})[:.](\d{2})\b/, (m) => ({ h: Number(m[1]), min: Number(m[2]) })],
    [/\b(\d{1,2})(?:[:.](\d{2}))?\s*baje\s*(?:tak|se pehle|se pahle|se pehele)\b/, (m) => ({ h: Number(m[1]), min: Number(m[2] ?? 0) })],
    // A bare hour needs words about arriving, so "for 2 by 3 friends" or "rated 4 by users" isn't a time.
    [/\b(?:arrive|arrives|arriving|delivered|deliver it|here|reach|reaches|get it|have it|need it|want it|eat|dinner|lunch|breakfast)\b[^.?!]{0,24}?\b(?:by|before|till|until)\s+(\d{1,2})\b(?![:.]?\d|\s*(?:min|mins|minutes|hours?|people|persons|rs|rupees|₹|%|km|stars?))/, (m) => ({ h: Number(m[1]), min: 0 })],
  ];
  for (const [re, f] of rules) {
    const m = t.match(re);
    const v = m && f(m);
    if (!v || v.h > 24 || v.min > 59) continue;
    let h = v.h;
    if (v.ampm === "pm" && h < 12) h += 12;
    if (v.ampm === "am" && h === 12) h = 24; // "by 12 am" means tonight's midnight
    return { at: h * 60 + v.min, match: re, explicit: !!v.ampm || v.h > 12 || v.h === 0 };
  }
  return null;
}

/** The deadline in a message, if it states one, and the regex that matched (so a caller can remove it). */
export function readDeadline(text: string, now: Date): (Deadline & { match: RegExp }) | null {
  const t = text.toLowerCase();
  const d = durationMinutes(t);
  if (d) return { minutes: d.minutes, label: `within ${d.minutes} min`, match: d.match };
  const c = clockMinutes(t);
  if (!c) return null;
  const nowMin = istMinutesOfDay(now);
  let target = c.at;
  if (!c.explicit) {
    // "by 8": the next 8 o'clock within twelve hours.
    while (target <= nowMin) target += 12 * 60;
    if (target - nowMin > 12 * 60) target -= 12 * 60;
  }
  const minutes = target - nowMin;
  if (minutes <= 0) return { passed: true, label: label(c.at % (24 * 60)), match: c.match };
  return { minutes, label: label(target % (24 * 60)), match: c.match };
}
