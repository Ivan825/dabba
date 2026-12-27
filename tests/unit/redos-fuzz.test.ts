import { beforeAll, describe, expect, it } from "vitest";
import { allergenFloor, interpretQuery, readAllergyLists, allergySyntax, tidyInput } from "@/lib/commerce/catalogue";
import { allergyAnswer, limitsFromMessage, limitsFromTurn, statedQuantity, referencedOption, isAffirmative, headcount } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";
import { quickest } from "../helpers/timing";

process.env.GENIE_MODEL_READER = "0";

/**
 * Seeded fuzz for slow patterns. Every message is built from the pieces the readers' patterns are made of
 * (allergen words, joining words, punctuation, brackets, notes, filler, dish words), so a regex with
 * overlapping repeats shows up as a slow case here before it ships. Two real hangs tonight would have.
 */
const PIECES = [
  "peanuts", "dairy", "eggs", "milk", "soy", "tree nuts", "kaju", "doodh", "paneer", "egg fried rice", "butter chicken", "biryani",
  "and", "or", "aur", "plus", "nor", "ya", "n", "&", "and/or", "also", "too", "bhi",
  ",", ", ", " , ", "-", " - ", ":", ";", "/", "+", "...", "..", "!", "?", "(", ")", "[", "]", "(severe)", "(mild)", "[epipen]",
  "allergic to", "allergy", "no", "not", "without", "can't have", "se", "hai", "nahi", "mat daalna", "umm", "the", "some", "very", "please",
  "1", "2", "300", "₹", "under", "for", "people", "first", "second", "one", "🥜", "मूंगफली", "और",
];
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const cases: string[] = [];
const r = rng(20261227);
for (let i = 0; i < 160; i++) {
  const len = 40 + Math.floor(r() * 560);
  let s = "";
  // Runs of one or two pieces repeated are what nested repeats choke on.
  const a = PIECES[Math.floor(r() * PIECES.length)];
  const b = PIECES[Math.floor(r() * PIECES.length)];
  while (s.length < len) s += r() < 0.7 ? `${r() < 0.5 ? a : b}${r() < 0.6 ? " " : ""}` : `${PIECES[Math.floor(r() * PIECES.length)]} `;
  cases.push(s.slice(0, len));
}

describe("no reader is slow on fuzzed input", () => {
  // Warm every reader once (regex compilation, JIT): time the readers on fuzz, not the first call.
  beforeAll(() => {
    const w = "allergic to peanuts and eggs, 2 dosas under 300";
    limitsFromTurn(w, "Any allergies?"); limitsFromMessage(w); allergyAnswer(w, "Any allergies?"); readAllergyLists(w); allergySyntax(w); allergenFloor(w); interpretQuery(w, {}); tidyInput(w); normaliseAllergens(["peanuts"]); statedQuantity(w, "Masala Dosa"); referencedOption(w, "1. Masala Dosa 2. Idli Sambar", ["Masala Dosa", "Idli Sambar"]); isAffirmative("yes"); headcount(w);
  });
  it.each(cases.map((c, i) => [i, c] as const))("case %d", (_i, c0) => {
    const read = (c: string) => {
    tidyInput(c);
    allergySyntax(c.slice(0, 600));
    readAllergyLists(c.slice(0, 600));
    allergenFloor(c);
    interpretQuery(c, {});
    limitsFromMessage(c);
    limitsFromTurn(c, "Any allergies?");
    allergyAnswer(c, "Any food allergies I should know about?");
    statedQuantity(c, "Masala Dosa");
    referencedOption(c, "1. Masala Dosa 2. Idli Sambar", ["Masala Dosa", "Idli Sambar"]);
    isAffirmative(c);
    headcount(c);
    normaliseAllergens([c.slice(0, 120)]);
    };
    expect(quickest(c0, read, 300)).toBeLessThan(300);
  });
});
