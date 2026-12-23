/**
 * Tap-to-answer chips for a question Genie just asked, read from the reply in code:
 *   - a list of choices ("- North Indian (paneer, dal)\n- Veg biryani") → one chip per choice
 *   - alternatives in the question ("the dosa or the idli?")          → one chip per alternative
 *   - a plain yes/no question ("Want me to look for a pulao?")        → Yes / No
 * A chip only sends its words as the person's next message; a "Yes" still goes through the same
 * code gates as a typed yes, so it can never confirm an order it isn't about.
 */
const clean = (s: string) =>
  s
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/[*_`]/g, "")
    .replace(/\s*\([^)]*\)\s*$/, "") // "North Indian (paneer, dal)" → "North Indian"
    .replace(/,?\s+(like|e\.g\.|such as)\s.*$/i, "") // "Something light, like chaat" → "Something light"
    .replace(/^(.{20,}?),\s.*$/, "$1") // a long option is cut at its first comma
    .replace(/[.:;,!?]+$/, "")
    .trim();

const ok = (xs: string[]) => {
  const u = [...new Set(xs.map(clean).filter((x) => x.length >= 2 && x.length <= 46))];
  return u.length >= 2 && u.length <= 5 ? u : null;
};

export function quickReplies(reply: string): string[] {
  const text = reply.trim();
  if (!text.endsWith("?")) return [];
  const lines = text.split("\n").map((l) => l.trim());
  const last = lines[lines.length - 1];

  // A list of choices just above the question.
  const items = lines.filter((l) => /^([-*•]|\d+[.)])\s+/.test(l)).map((l) => l.replace(/^([-*•]|\d+[.)])\s+/, ""));
  const fromList = items.length ? ok(items.map((i) => i.split(/\s[–—-]\s|:\s/)[0])) : null;
  if (fromList) return fromList;

  // "Should I add the noodles, or would you like to try a different dish?": a yes, or the other
  // question's own suggestion ("Try a different dish"), never a chip cut out of the second question.
  const either = last.match(/^(.*?),?\s+or\s+(?:would you (?:like|prefer|rather)(?: me)?(?: to)?|do you want(?: me)?(?: to)?|should i|shall i|want me to|would you)\s+(.+?)\?$/i);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const short = (x: string) => x.split(/\s+/).length <= 6 && x.length <= 40;
  if (either && /\b(shall|should|want me to|would you like me to|can i)\b/i.test(either[1])) {
    const other = clean(either[2]);
    return ["Yes", short(other) ? cap(other) : "Something else"];
  }
  // "Would you like the noodles, or shall I look for other Chinese dishes?": the thing offered, or the other plan.
  const offer = either?.[1].match(/^(?:would you (?:like|prefer)|do you want|want)\s+(.+)$/i);
  if (either && offer) {
    const first = clean(offer[1]);
    const other = clean(either[2]);
    if (short(first)) return [cap(first), short(other) ? cap(other) : "Something else"];
  }

  // "…, the dosa or the idli?"
  const q = last.replace(/^.*?\b(would you like|would you prefer|do you want|(?:shall|should) i (?:get|go with|add|order)|go with|prefer|want)\b\s*/i, "").replace(/\?$/, "");
  if (/\bor\b/i.test(q) && !/\bor (something|anything|else|not)\b/i.test(q)) {
    const parts = ok(q.split(/,\s*|\s+or\s+/i).map((p) => p.replace(/^(the|a|an|go with|with)\s+/i, "")));
    if (parts && parts.every((p) => p.split(/\s+/).length <= 5)) return parts;
  }

  // A yes/no question.
  if (/^(shall|should|would|do|does|can|could|want|is|are|will)\b/i.test(last.replace(/^[^A-Za-z]+/, "")) || /\b(want me to|shall i|should i|would you like me to)\b/i.test(last)) {
    return ["Yes", "No"];
  }
  return [];
}
