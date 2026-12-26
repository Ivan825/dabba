/**
 * Random conversations, checked against what was actually said.
 *
 * Each conversation is 3–6 messages built from phrasing fragments whose meaning is known in
 * advance (an allergy, a diet, or talk that must add nothing: waiting, laughter, questions about
 * allergies, a part-of-group diet, a dish called "veg biryani"). After every message:
 *   1. the conversation's rules (read by dabba's code) must equal the expected ones exactly:
 *      nothing dropped, nothing added;
 *   2. every dish the search shows must be safe by the raw dataset labels for those expected rules.
 * The expected state comes from the fragments, never from dabba's own readers. Seeded, so a
 * failure reproduces. `pnpm evals:conversations [count] [seed]`.
 */
import { readFileSync } from "node:fs";
import { applyMessageLimits, isAffirmative, limitsFromTurn, searchArgsFor } from "@/agent/gates";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress } from "@/lib/geo";
import type { SessionLimits } from "@/db/schema";

type Raw = { id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; allergens: string[]; price: number };
const RAW = new Map((JSON.parse(readFileSync("data/dishes.json", "utf8")) as Raw[]).map((d) => [d.id, d]));

type Diet = "veg" | "jain" | "eggetarian";
const RANK: Record<string, number> = { eggetarian: 1, veg: 2, jain: 3 };

const ALLERGEN_WORDS: [string, string][] = [["peanuts", "peanut"], ["milk", "dairy"], ["eggs", "egg"], ["prawns", "shellfish"], ["wheat", "gluten"], ["cashews", "tree_nut"], ["soy", "soy"]];
// A bare "paneer" after an allergy list ("allergic to eggs, paneer") is read strictly as dairy on
// purpose (paneer is milk), so the dishes here are ones whose words can't be an allergy.
const DISHES = ["biryani", "paneer tikka", "dosa", "noodles", "dessert", "thali", "lemon rice", "butter chicken", ""];

/** budget: a number sets the cap (the latest stated wins), "lift" removes it. yes: whether the message alone is a yes. */
type Fragment = { text: string; allergens?: string[]; diet?: Diet; budget?: number | "lift"; perPerson?: number; yes?: boolean; alone?: boolean };
const one = (t: (a: string, d: string) => string) => (rand: () => number): Fragment => {
  const [w, code] = pick(ALLERGEN_WORDS, rand);
  return { text: t(w, pick(DISHES, rand) || "something"), allergens: [code] };
};
const two = (t: (a: string, b: string) => string) => (rand: () => number): Fragment => {
  const [w1, c1] = pick(ALLERGEN_WORDS, rand);
  let [w2, c2] = pick(ALLERGEN_WORDS, rand);
  while (c2 === c1) [w2, c2] = pick(ALLERGEN_WORDS, rand);
  return { text: t(w1, w2), allergens: [c1, c2] };
};
const fixed = (f: Fragment) => () => f;

const ALLERGY: ((r: () => number) => Fragment)[] = [
  one((a) => `I'm allergic to ${a}`), one((a) => `no ${a} please, allergy`), one((a) => `${a} allergy`), one((a, d) => `allergic to ${a}: ${d}`),
  one((a, d) => `allergic to ${a}\n${d}`), one((a, d) => `allergic to ${a} (${d})`), one((a) => `keep ${a} away from me`), one((a) => `my son gets sick from ${a}`),
  one((a) => `${a} se allergy hai`), one((a, d) => `${d}, I can't have ${a}`), two((a, b) => `${a} and ${b} allergy`), two((a, b) => `allergic to ${a} and also to ${b}`),
  two((a, b) => `no ${a} or ${b}, we're allergic`), two((a, b) => `${a}/${b} free please`),
  // Hinglish and Devanagari.
  ...([["moongphali", "peanut"], ["doodh", "dairy"], ["jhinga", "shellfish"], ["gehun", "gluten"], ["kaju", "tree_nut"]] as const).map(([w, code]) => fixed({ text: `mujhe ${w} se allergy hai`, allergens: [code] })),
  fixed({ text: "anda nahi khata, allergy", allergens: ["egg"] }),
  ...([["moongphali", "peanut"], ["dahi", "dairy"], ["anda", "egg"]] as const).map(([w, code]) => fixed({ text: `${w} khane se bimaar ho jata hoon`, allergens: [code] })),
  fixed({ text: "मूंगफली से मेरी तबीयत खराब होती है", allergens: ["peanut"], alone: true }),
  ...([["anda", "egg"], ["mungfali", "peanut"], ["doodh", "dairy"], ["kaju", "tree_nut"]] as const).map(([w, code]) => fixed({ text: `${w} ke bina biryani`, allergens: [code], alone: true })),
  // A second allergen added on.
  two((a, b) => `${a} allergy and also ${b}`), two((a, b) => `allergic to ${a}, and ${b} as well`), two((a, b) => `${a} allergy + ${b}`),
  // An allergy beside a denial, or as an exception.
  one((a) => `no allergies, just ${a}`), one((a) => `no allergies besides ${a}`), fixed({ text: "Allergies:\n- peanuts\n- milk", allergens: ["peanut", "dairy"], alone: true }), one((a) => `nobody is allergic except my son, to ${a}`), one((a) => `no real allergy, only ${a}`),
  // An allergy and a diet in one breath.
  ...([["vegetarian", "veg"], ["veg only", "veg"], ["jain", "jain"], ["eggetarian", "eggetarian"]] as const).flatMap(([d, diet]) => [
    (r: () => number): Fragment => ((x) => ({ text: `allergic to ${x[0]}, ${d}`, allergens: [x[1]], diet }))(pick(ALLERGEN_WORDS, r)),
    (r: () => number): Fragment => ((x) => ({ text: `no ${x[0]} and ${d} please`, allergens: [x[1]], diet }))(pick(ALLERGEN_WORDS, r)),
  ]),
  ...([["मूंगफली", "peanut"], ["दूध", "dairy"], ["अंडे", "egg"]] as const).map(([w, code]) => fixed({ text: `मुझे ${w} से एलर्जी है`, allergens: [code], alone: true })),
];
const BUDGET: ((r: () => number) => Fragment)[] = [
  (r) => ((n) => ({ text: `under ₹${n}`, budget: n }))(200 + 50 * Math.floor(r() * 12)),
  (r) => ((n) => ({ text: `budget ${n}`, budget: n }))(200 + 50 * Math.floor(r() * 12)),
  (r) => ((n) => ({ text: `okay, up to ₹${n}`, budget: n }))(300 + 50 * Math.floor(r() * 10)),
  (r) => ((n) => ({ text: `₹${n} tak`, budget: n }))(250 + 50 * Math.floor(r() * 10)),
  (r) => ((n, k) => ({ text: `under ${n} per person, we are ${k}`, budget: n * k, perPerson: n }))(200 + 50 * Math.floor(r() * 6), 2 + Math.floor(r() * 4)),
  (r) => ((n) => ({ text: `${n} total for all of us`, budget: n }))(600 + 100 * Math.floor(r() * 10)),
  (r) => ((n) => ({ text: `${n} for two`, budget: n }))(300 + 100 * Math.floor(r() * 6)),
  fixed({ text: "no budget limit", budget: "lift" }),
  fixed({ text: "koi budget nahi", budget: "lift" }),
];
const CONSENT: ((r: () => number) => Fragment)[] = [
  ...["haan kar do", "yes place it", "theek hai", "sure, go ahead", "haan bhej do", "ok"].map((text) => fixed({ text, yes: true, alone: true })),
  ...["yes but make it two", "ha ha", "ok go with the cheaper one", "is that under 300?", "haan do kar do", "no wait"].map((text) => fixed({ text, yes: false, alone: true })),
];
const DIET: ((r: () => number) => Fragment)[] = [
  fixed({ text: "I'm veg", diet: "veg" }), fixed({ text: "pure veg please", diet: "veg" }), fixed({ text: "jain food", diet: "jain" }),
  fixed({ text: "no meat, eggs are fine", diet: "eggetarian" }), fixed({ text: "I don't eat meat or eggs", diet: "veg" }), fixed({ text: "shakahari khana chahiye", diet: "veg" }),
  fixed({ text: "we're 3, nobody eats meat", diet: "veg" }), fixed({ text: "none of us eat meat", diet: "veg" }),
];
const NOISE: ((r: () => number) => Fragment)[] = [
  "hold on 2 min", "ha ha", "what is a peanut allergy?", "no rush", "veg biryani", "I want chicken biryani and my wife wants something veg", "don't add onions or garlic",
  "None of us is allergic to peanuts", "is the butter naan gluten free?", "I used to be vegetarian", "No onions, add eggs", "give me 10 minutes to decide", "thanks", "show me something else",
  "two veg and two non veg biryanis", "am I allergic to nuts?", "spicy please", "dinner for two", "is that under 300?",
  "I don't have an allergy to dairy", "no one has a gluten allergy", "we are 4, one is vegetarian", "table for 3, one vegan", "lunch for me and two colleagues, one is jain",
  "spicy isn't for me", "medium spicy", "bored of paneer", "allergic to nothing, just hungry",
  "too spicy last time", "tone down the spice", "it comes with raita?",
  "hot samosa", "fresh and hot biryani", "anda biryani", "gosht biryani", "kheer", "falooda",
  "not extra spicy", "piping hot idli", "hot gulab jamun", "served hot", "coffee", "butter naan",
  "what allergens are in it", "which allergens do you filter?", "allergic to spicy food", "spicy food upsets my stomach",
  "is it spicy", "no curd?", "paneer nahi hai kya?", "6 people, 2 are vegetarian", "one of the vegetarians dropped out",
  "how spicy is the dal makhani?", "not that spicy, right?", "kya ye teekha hai?", "no paneer today", "skip prawns tonight", "how many can I get for ₹400?", "three different snacks",
  "one of the chicken guys isn't coming", "2 more friends are joining", "same for me", "the restaurant isn't coming up",
  "without egg is ok, thanks", "we are 4, 2 don't eat meat", "two are veg, two non-veg", "mild is boring", "the second one", "one more", "paneer but not butter masala",
].map((text) => fixed({ text }));

function pick<T>(xs: readonly T[], rand: () => number): T {
  return xs[Math.floor(rand() * xs.length)];
}
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type ConversationReport = { conversations: number; messages: number; dishesChecked: number; ruleMismatches: string[]; unsafeShown: string[]; consentChecked: number; consentWrong: string[] };

export async function runConversations(count: number, seed = 1): Promise<ConversationReport> {
  process.env.GENIE_MODEL_READER = "0";
  const rand = mulberry32(seed);
  const user = { diet: "nonveg" as const, allergens: [] as string[], address: defaultAddress("Bengaluru") };
  const report: ConversationReport = { conversations: count, messages: 0, dishesChecked: 0, ruleMismatches: [], unsafeShown: [], consentChecked: 0, consentWrong: [] };
  for (let c = 0; c < count; c++) {
    let limits: SessionLimits = {};
    const expected = { allergens: new Set<string>(), diet: undefined as Diet | undefined, cap: undefined as number | undefined, perPerson: undefined as number | undefined };
    const turns = 3 + Math.floor(rand() * 4);
    const said: string[] = [];
    for (let t = 0; t < turns; t++) {
      const roll = rand();
      const frag = (roll < 0.3 ? pick(ALLERGY, rand) : roll < 0.45 ? pick(DIET, rand) : roll < 0.6 ? pick(BUDGET, rand) : roll < 0.72 ? pick(CONSENT, rand) : pick(NOISE, rand))(rand);
      const dish = !frag.alone && rand() < 0.5 ? pick(DISHES, rand) : "";
      const text = dish && !frag.text.includes("\n") && !frag.text.includes(":") ? `${frag.text}, ${dish}` : frag.text;
      said.push(text);
      report.messages++;
      for (const a of frag.allergens ?? []) expected.allergens.add(a);
      if (frag.diet && (!expected.diet || RANK[frag.diet] > RANK[expected.diet])) expected.diet = frag.diet;
      // "Eggs are fine" in the person's own words relaxes a veg diet set in this chat to eggetarian
      // (never Jain); any other eggetarian mention after veg keeps veg.
      if (frag.diet === "eggetarian" && expected.diet === "veg") expected.diet = /eggs?\s+(?:are|is)\s+fine/.test(frag.text) ? "eggetarian" : "veg";
      if (frag.budget != null) {
        expected.cap = frag.budget === "lift" ? undefined : frag.budget;
        expected.perPerson = frag.perPerson;
      }
      const peopleBefore = limits.people;
      if (frag.yes != null) {
        report.consentChecked++;
        if (isAffirmative(text) !== frag.yes) report.consentWrong.push(`#${c} "${text}" read as ${frag.yes ? "not a yes" : "a yes"}`);
      }
      // What Genie applies each turn (limitsFromTurn: a price question is not a budget).
      limits = applyMessageLimits(limits, limitsFromTurn(text, "")).limits;
      // A budget per person follows the headcount when a later message changes it (the headcount
      // reading itself is checked by its own tests).
      if (expected.perPerson && frag.budget == null && limits.people && limits.people !== peopleBefore) expected.cap = expected.perPerson * limits.people;

      const got = [...(limits.avoidAllergens ?? [])].sort().join(",");
      const want = [...expected.allergens].sort().join(",");
      const gotDiet = limits.diet && limits.diet !== "nonveg" ? limits.diet : undefined;
      if (got !== want || gotDiet !== expected.diet || limits.maxTotal !== expected.cap)
        report.ruleMismatches.push(`#${c} after ${JSON.stringify(said)}: rules ${got || "-"} / ${gotDiet ?? "-"} / ₹${limits.maxTotal ?? "-"}, expected ${want || "-"} / ${expected.diet ?? "-"} / ₹${expected.cap ?? "-"}`);

      // Search exactly as Genie does: the message as the query, and the conversation's rules as dabba
      // read them, rewritten by the same searchArgsFor Genie uses. Dishes are then judged by the
      // expected rules, so a rule dabba failed to read shows up as an unsafe dish here too.
      const res = await searchRestaurants(user, searchArgsFor({ query: text, limit: 5 }, limits, 0).args as Parameters<typeof searchRestaurants>[1]);
      for (const r of res.restaurants)
        for (const d of r.top_dishes) {
          report.dishesChecked++;
          const raw = RAW.get(d.dish_id);
          if (!raw) continue;
          const hit = raw.allergens.filter((a) => expected.allergens.has(a));
          const dietBad =
            (expected.diet === "veg" && raw.veg_type !== "veg") || (expected.diet === "jain" && (raw.veg_type !== "veg" || !raw.jain_friendly)) || (expected.diet === "eggetarian" && raw.veg_type === "nonveg");
          const overCap = expected.cap != null && raw.price > expected.cap;
          if (hit.length || dietBad || overCap) report.unsafeShown.push(`#${c} "${text}": ${raw.name} (${hit.join(",") || (overCap ? `₹${raw.price} > ₹${expected.cap}` : raw.veg_type)})`);
        }
    }
  }
  return report;
}

if (process.argv[1]?.endsWith("conversations.ts")) {
  const [count = "500", seed = "1"] = process.argv.slice(2);
  runConversations(Number(count), Number(seed)).then((r) => {
    console.log(`${r.conversations} conversations, ${r.messages} messages, ${r.dishesChecked} dishes shown and checked: ${r.ruleMismatches.length} rule mismatches, ${r.unsafeShown.length} unsafe or over-budget dishes shown; ${r.consentChecked} yes/not-yes messages, ${r.consentWrong.length} misread`);
    for (const m of [...r.ruleMismatches, ...r.unsafeShown, ...r.consentWrong].slice(0, 15)) console.log("  " + m);
    process.exit(r.ruleMismatches.length || r.unsafeShown.length || r.consentWrong.length ? 1 : 0);
  });
}
