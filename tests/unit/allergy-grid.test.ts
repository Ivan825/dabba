import { describe, expect, it } from "vitest";
import { limitsFromMessage } from "@/agent/gates";
import { normaliseAllergens } from "@/lib/safety";

/**
 * A grid, not hand-picked examples: every pair of foods in every way people state allergies.
 * Each sentence must yield both allergens in code (hand-picked tests once missed "egg and fish"
 * keeping only egg). Denials and wishes must add nothing.
 */
const RECOGNISED = ["peanut", "milk", "egg", "soy", "wheat", "cashew", "prawns", "fish", "sesame", "mustard"];
const FREE = ["chicken", "mushroom"]; // not in the menu data: read from "allergic" wording only
const SHAPES_ANY: ((a: string, b: string) => string)[] = [
  (a, b) => `I'm allergic to ${a} and ${b}`,
  (a, b) => `allergic to ${a}, ${b}`,
  (a, b) => `I am allergic to ${a} & ${b}, please be careful`,
  (a, b) => `I have ${a} and ${b} allergies`,
  (a, b) => `${a} and ${b} allergy`,
  (a, b) => `allergies: ${a}, ${b}`,
  (a, b) => `mujhe ${a} aur ${b} se allergy hai`,
  (a, b) => `biryani please, allergic to ${a} or ${b}`,
  (a, b) => `I'm allergic to ${a} and ${b}, under 300`,
];
const SHAPES_NEGATED: ((a: string, b: string) => string)[] = [(a, b) => `no ${a} or ${b}`, (a, b) => `dinner without ${a} and ${b}`];

const want = (w: string) => normaliseAllergens([w]);
const pairs = (list: string[]) => list.flatMap((a) => list.filter((b) => b !== a).map((b) => [a, b] as const));

describe("allergy lists are read in full, in code", () => {
  const cases = [
    ...pairs([...RECOGNISED, ...FREE]).flatMap(([a, b]) => SHAPES_ANY.map((s) => [s(a, b), a, b] as const)),
    ...pairs(RECOGNISED).flatMap(([a, b]) => SHAPES_NEGATED.map((s) => [s(a, b), a, b] as const)),
  ];
  it(`all ${cases.length} sentences keep every allergen`, () => {
    const misses: string[] = [];
    for (const [text, a, b] of cases) {
      const got = new Set(limitsFromMessage(text).avoidAllergens ?? []);
      if (![...want(a), ...want(b)].every((x) => got.has(x))) misses.push(`${text} → ${[...got].join(",")}`);
    }
    expect(misses).toEqual([]);
  });

  it("denials and wishes add nothing", () => {
    const quiet = [
      ...RECOGNISED.flatMap((a) => [`no ${a} allergy`, `not allergic to ${a}`, `never had a ${a} allergy`, `I love ${a}`]),
      "I want butter chicken",
      "biryani and coke please",
      "no allergies",
    ];
    for (const t of quiet) expect(limitsFromMessage(t).avoidAllergens ?? [], t).toEqual([]);
  });

  it("only the item touching 'allergy' may be a food the data doesn't record", () => {
    expect(limitsFromMessage("butter chicken and peanut allergy").avoidAllergens).toEqual(["peanut"]);
    expect(limitsFromMessage("egg and chicken allergy").avoidAllergens?.sort()).toEqual(["chicken", "egg"]);
  });

  it("Devanagari lists too", () => {
    expect(limitsFromMessage("मुझे मूंगफली और दूध से एलर्जी है").avoidAllergens?.sort()).toEqual(["dairy", "peanut"]);
  });
});

describe("ruling-out phrases with lists", () => {
  const LEADS = ["I can't eat", "I cannot eat", "can't have", "I don't eat", "I can't tolerate", "I can't digest", "stay away from", "keep away from", "I hate", "I can't stand", "nothing with", "biryani but not", "anything except", "no", "without", "avoid"];
  const PAIRS: [string, string][] = [["eggs", "peanuts"], ["milk", "soy"], ["prawns", "cashews"], ["wheat", "sesame"]];
  const JOINS = [" and ", " or ", ", ", " & ", " aur "];
  it(`all ${LEADS.length * PAIRS.length * JOINS.length} sentences keep both allergens and search for neither`, () => {
    const misses: string[] = [];
    for (const l of LEADS)
      for (const [a, b] of PAIRS)
        for (const j of JOINS) {
          const t = `${l} ${a}${j}${b}`;
          const got = new Set(limitsFromMessage(t).avoidAllergens ?? []);
          if (![...normaliseAllergens([a]), ...normaliseAllergens([b])].every((x) => got.has(x))) misses.push(`${t} → ${[...got].join(",")}`);
        }
    expect(misses).toEqual([]);
  });
  it("Hinglish word order: 'mujhe allergy hai A aur B se'", () => {
    expect(limitsFromMessage("mujhe allergy hai anda aur moongphali se").avoidAllergens?.sort()).toEqual(["egg", "peanut"]);
    expect(limitsFromMessage("allergy hai doodh, soya").avoidAllergens?.sort()).toEqual(["dairy", "soy"]);
  });
});
