/**
 * Is what Genie says backed by what the tools returned in this chat? A reply can quote a price or a
 * delivery time no tool gave ("Veg Fried Rice ₹180, 30 min" after a search that found nothing), or
 * name a real dish that never came up. Checked in code after each reply; each finding becomes a
 * correction in the chat. Amounts used to compare ("₹34 over your limit") are not prices and are
 * skipped.
 */
export type Unseen = { kind: "unseen_price"; said: number } | { kind: "unseen_eta"; said: number } | { kind: "unseen_dish"; name: string };

const COMPARE = /\b(over|under|within|up to|upto|limit|budget|more than|less than|below|above|cap|save|saving|cheaper|extra|difference|off|only|max|maximum|minimum|left|remaining|reply|say|type|write|tell me)\b/i;

/** Every number a tool returned (prices, totals, line totals, times) or the person said. */
export function numbersIn(text: string): number[] {
  return [...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ""))).filter((n) => Number.isFinite(n));
}

const base = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "").trim();

/** Every dish name and price the tools returned ("name":"…","price":N, escaped or not). */
function pricesByName(text: string): Map<string, Set<number>> {
  const out = new Map<string, Set<number>>();
  for (const m of text.matchAll(/\\?"name\\?":\\?"(.{3,80}?)\\?",\\?"price\\?":(\d+)/g)) {
    for (const key of [m[1].toLowerCase(), base(m[1]).toLowerCase()]) {
      if (!out.has(key)) out.set(key, new Set());
      out.get(key)!.add(Number(m[2]));
    }
  }
  return out;
}

const sentenceAt = (text: string, at: number) => {
  const start = Math.max(text.lastIndexOf("\n", at), text.lastIndexOf(". ", at)) + 1;
  const ends = [text.indexOf("\n", at), text.indexOf(". ", at)].filter((i) => i >= 0);
  return text.slice(start, ends.length ? Math.min(...ends) : text.length).toLowerCase();
};

/** The possible totals of two or three dishes named in one sentence (each at any size it was seen at). */
function sumOfNamed(sentence: string, priced: Map<string, Set<number>>): Set<number> {
  const named: string[] = [];
  for (const n of [...priced.keys()].sort((a, b) => b.length - a.length)) {
    if (n.length >= 4 && sentence.includes(n) && !named.some((x) => x.includes(n))) named.push(n);
  }
  if (named.length < 2 || named.length > 3) return new Set();
  let sums = new Set<number>([0]);
  for (const n of named) {
    const next = new Set<number>();
    for (const s of sums) for (const p of priced.get(n)!) if (next.size < 200) next.add(s + p);
    sums = next;
  }
  return sums;
}

/** `seen.text` is everything the tools returned in this chat, plus the person's own messages. */
export function unseenFacts(reply: string, seen: { text: string; numbers: number[]; knownDishes: readonly string[] }): Unseen[] {
  const out: Unseen[] = [];
  const nums = new Set(seen.numbers);
  const priceOk = (n: number) => nums.has(n) || [...nums].some((p) => p >= 20 && n % p === 0 && n / p <= 20);
  const priced = pricesByName(seen.text);
  for (const m of reply.matchAll(/₹\s?(\d[\d,]*)/g)) {
    const said = Number(m[1].replace(/,/g, ""));
    const around = reply.slice(Math.max(0, m.index! - 30), m.index! + m[0].length + 25);
    if (COMPARE.test(around) || priceOk(said)) continue;
    // "Butter Chicken (Special) + Jeera Rice: ₹818 total": the dishes named in that sentence, added up.
    if (sumOfNamed(sentenceAt(reply, m.index!), priced).has(said)) continue;
    if (!out.some((u) => u.kind === "unseen_price" && u.said === said)) out.push({ kind: "unseen_price", said });
  }
  for (const m of reply.matchAll(/\b(\d{1,3})(?:\s?-\s?(\d{1,3}))?\s?(?:min|mins|minutes)\b/gi)) {
    const said = Number(m[2] ?? m[1]);
    const around = reply.slice(Math.max(0, m.index! - 30), m.index! + m[0].length + 10);
    if (/\b(within|under|in under|less than|more than|over|limit|asked)\b/i.test(around)) continue;
    if ([...nums].some((n) => Math.abs(n - said) <= 5)) continue;
    if (!out.some((u) => u.kind === "unseen_eta" && u.said === said)) out.push({ kind: "unseen_eta", said });
  }
  const seenLower = seen.text.toLowerCase();
  // A dish counts as offered only in a sentence that quotes a price or a time; "North Indian
  // (paneer, dal makhani)" in a question is an example, not a claim that it's on the menu.
  const replyLower = reply
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => /₹\s?\d|\d\s?(min|mins|minutes)\b/i.test(sentence))
    .join("\n")
    .toLowerCase();
  const names = [...new Set(seen.knownDishes.map(base))].filter((n) => n.length >= 5).sort((a, b) => b.length - a.length);
  const claimed: string[] = [];
  for (const n of names) {
    const ln = n.toLowerCase();
    if (!new RegExp(`\\b${ln.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(replyLower)) continue;
    if (claimed.some((c) => c.includes(ln))) continue; // "Paneer Tikka" inside "Paneer Tikka Masala"
    claimed.push(ln);
    if (!seenLower.includes(ln)) out.push({ kind: "unseen_dish", name: n });
  }
  return out;
}

type Call = { name: string; input?: unknown; ok?: boolean; result?: unknown };
const ACKNOWLEDGED = /\b(closest|instead|similar|nearest|alternative|substitute|isn'?t (on|available)|not (on|available)|unavailable|don'?t have|doesn'?t have|couldn'?t find|can'?t find|no (one|restaurant|menu)|nahi (hai|mila))\b/i;

/**
 * A dish added this turn in place of one that isn't on the menu, with the reply never saying so:
 * the person asked for "paneer pakora", search had no dish with those words (exact_matches 0), and
 * Genie added Kadai Paneer. Fine as a suggestion the person accepts; not fine passed off as the dish.
 */
export function silentSubstitutes(reply: string, calls: readonly Call[], personSaid?: string): { asked: string; added: string }[] {
  const out: { asked: string; added: string }[] = [];
  let asked: string | undefined;
  for (const c of calls) {
    if (c.name === "search_restaurants" && c.ok) {
      const r = c.result as { asked_for?: string; exact_matches?: number } | undefined;
      asked = r?.asked_for && r.exact_matches === 0 ? r.asked_for : undefined;
    }
    if (c.name !== "add_to_cart" || !c.ok || !asked) continue;
    const dishId = String((c.input as { dish_id?: string } | undefined)?.dish_id ?? "").toUpperCase();
    const added = (c.result as { items?: { dish_id: string; name: string }[] } | undefined)?.items?.find((i) => i.dish_id === dishId)?.name;
    if (!added) continue;
    const name = added.toLowerCase();
    const stem = (w: string) => w.toLowerCase().slice(0, Math.max(4, w.length - 1));
    const missing = asked.split(" ").filter((w) => !name.includes(stem(w)));
    if (!missing.length) continue;
    // Only a dish the person asked for can be swapped: when they said "you pick", the search words
    // are Genie's own (FAILURES #22).
    if (personSaid !== undefined && !missing.some((w) => personSaid.toLowerCase().includes(stem(w)))) continue;
    const lower = reply.toLowerCase();
    if (ACKNOWLEDGED.test(reply) || missing.some((w) => lower.includes(w.toLowerCase().slice(0, Math.max(4, w.length - 1))))) continue;
    out.push({ asked, added });
  }
  return out;
}

const SAYS_UNAVAILABLE =
  /\b((isn.?t|is not|aren.?t|are not|not) (available|sold|offered|on (the|any) menus?)|(couldn.?t|could not|can.?t|cannot|didn.?t|did not) find|no (restaurant|one|place|kitchen)s?\b[^.]{0,30}\b(sells?|has|have|serves?|offers?)|(don.?t|doesn.?t|do not|does not) (have|sell|serve)|unavailable|not on twiggy)\b/i;
/** A sentence about a limit, a time or a closed kitchen can rightly say "none" even when the dish exists. */
const QUALIFIED = /₹|\b(under|below|within|budget|limit|cheaper|minutes?|mins?|spicy|mild|closed|open|tonight|right now|fits?|safe|allerg|diet|veg)\b/i;

/**
 * Dishes a reply says aren't sold here, though an open restaurant in the person's city has them and
 * they fit the person's diet and allergies ("Sorry, no one sells Masala Dosa in Bengaluru" when
 * three places do). `soldHere` holds those dishes' names.
 */
export function falseUnavailable(reply: string, soldHere: readonly string[]): string[] {
  const names = [...new Set(soldHere.map(base))].filter((n) => n.length >= 5).sort((a, b) => b.length - a.length);
  const out = new Set<string>();
  for (const sentence of reply.split(/(?<=[.!?])\s+|\n+/)) {
    if (!SAYS_UNAVAILABLE.test(sentence) || QUALIFIED.test(sentence)) continue;
    const lower = sentence.toLowerCase();
    const claimed: string[] = [];
    for (const n of names) {
      const ln = n.toLowerCase();
      if (!new RegExp(`\\b${ln.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(lower) || claimed.some((c) => c.includes(ln))) continue;
      claimed.push(ln);
      out.add(n);
    }
  }
  return [...out];
}
