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

describe("misspelled allergies are still read", () => {
  const LEADS: ((x: string) => string)[] = [
    (x) => `I'm alergic to ${x}`,
    (x) => `I am allergik to ${x}`,
    (x) => `allegic to ${x}`,
    (x) => `${x} alergy`,
    (x) => `mujhe ${x} se alergy hai`,
    (x) => `I have ${x} alergies`,
    (x) => `${x} intolerent`,
  ];
  const FOODS = ["peanuts", "milk", "eggs", "prawns", "wheat", "soy"];
  it(`all ${LEADS.length * FOODS.length} sentences with a misspelled allergy word keep the allergen`, () => {
    const misses = LEADS.flatMap((l) => FOODS.map((f) => l(f))).filter((t, i) => !(limitsFromMessage(t).avoidAllergens ?? []).includes(normaliseAllergens([FOODS[i % FOODS.length]])[0]));
    expect(misses).toEqual([]);
  });
  const TYPOS: [string, string][] = [["penuts", "peanut"], ["peanutz", "peanut"], ["diary", "dairy"], ["shelfish", "shellfish"], ["glutten", "gluten"], ["eggz", "egg"], ["wallnuts", "tree_nut"], ["cashwes", "tree_nut"], ["soyaa", "soy"], ["shrimps", "shellfish"]];
  it.each(TYPOS)("'%s' means %s, in a profile list and in chat", (typo, code) => {
    expect(normaliseAllergens([typo])).toContain(code);
    expect(limitsFromMessage(`I'm allergic to ${typo}`).avoidAllergens).toContain(code);
    expect(limitsFromMessage(`no ${typo} please`).avoidAllergens).toContain(code);
  });
  it("ordinary words aren't turned into allergens", () => {
    for (const w of ["chicken", "mushroom", "rice", "onion", "potato", "paneer tikka", "already", "always"]) expect(normaliseAllergens([w]).some((a) => ["peanut", "tree_nut", "dairy", "gluten", "egg", "soy", "shellfish"].includes(a)), w).toBe(false);
    expect(limitsFromMessage("I already ordered, always spicy").avoidAllergens ?? []).toEqual([]);
  });
});

describe("other ways of saying a food is off limits", () => {
  it.each([
    ["peanuts are a problem for me", "peanut"],
    ["dairy is a problem", "dairy"],
    ["I'm sensitive to soy", "soy"],
    ["I have a problem with gluten", "gluten"],
    ["I can't do dairy", "dairy"],
    ["keep nuts out", "peanut"],
    ["eggs don't agree with me", "egg"],
    ["I react badly to prawns", "shellfish"],
  ])("%s → %s", (t, code) => {
    expect(limitsFromMessage(t).avoidAllergens).toContain(code);
  });
  it("lists work there too", () => {
    expect(limitsFromMessage("peanuts and dairy are a problem for me").avoidAllergens?.sort()).toEqual(["dairy", "peanut"]);
    expect(limitsFromMessage("I'm sensitive to soy and eggs").avoidAllergens?.sort()).toEqual(["egg", "soy"]);
  });
});

import { limitsFromTurn } from "@/agent/gates";

describe("denials never become allergies", () => {
  const DENIALS = [
    "no, I'm not allergic", "not allergic", "I'm not intolerant", "Im not alergic", "never been allergic", "I am not allergic to anything",
    "no allergies", "no allergy", "none", "no", "I don't have any allergies", "koi allergy nahi", "allergy nahi hai", "allergic nahi hoon",
    "I'm no longer allergic", "nope, not allergic", "I'm not really allergic", "not intolerant to anything",
  ];
  it(`all ${DENIALS.length} denials add nothing, even right after Genie asks`, () => {
    const asked = "Do you have any food allergies?";
    const wrong = DENIALS.filter((t) => (limitsFromMessage(t).avoidAllergens ?? []).length || (limitsFromTurn(t, asked).avoidAllergens ?? []).length);
    expect(wrong).toEqual([]);
  });
  it("a denial next to a real allergy keeps the real one", () => {
    expect(limitsFromMessage("I'm not allergic to dairy, but peanuts are a problem").avoidAllergens).toEqual(["peanut"]);
    expect(limitsFromMessage("not allergic to anything except shellfish").avoidAllergens).toEqual(["shellfish"]);
  });
});

import { retractedAllergens } from "@/agent/gates";

describe("label questions and taking an allergy back", () => {
  it.each(["is the butter naan gluten free?", "kya ye gluten free hai?", "is the dal makhani dairy free?", "are these nut free?", "is it egg free?", "does this come gluten-free?"])("%s adds no allergy", (t) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
  });
  it("asking for gluten-free food is still a filter", () => {
    expect(limitsFromMessage("is there anything gluten free?").avoidAllergens).toContain("gluten");
    expect(limitsFromMessage("gluten free biryani please").avoidAllergens).toContain("gluten");
  });
  it.each([
    ["I'm not allergic to gluten, I was just asking", ["gluten"]],
    ["not allergic to dairy just curious", ["dairy"]],
    ["eggs are fine for me", ["egg"]],
    ["mujhe gluten se allergy nahi", ["gluten"]],
  ])("%s takes back %j", (t, want) => {
    expect(retractedAllergens(t)).toEqual(want);
  });
});

describe("'no X' followed by why", () => {
  const FOODS: [string, string][] = [["peanuts", "peanut"], ["dairy", "dairy"], ["eggs", "egg"], ["prawns", "shellfish"], ["gluten", "gluten"], ["soy", "soy"]];
  const TAILS = [", I'm allergic", ". I'm allergic", " - severe allergy", ", mujhe allergy hai", ", allergic", " please, allergy", ", I have an allergy", "! allergic"];
  const LEADS = ["", "biryani, ", "lemon rice, ", "paneer tikka, "];
  it(`all ${FOODS.length * TAILS.length * LEADS.length} sentences keep the allergen`, () => {
    const misses = LEADS.flatMap((l) => FOODS.flatMap(([f, code]) => TAILS.map((tail) => [`${l}no ${f}${tail}`, code] as const))).filter(([t, code]) => !(limitsFromMessage(t).avoidAllergens ?? []).includes(code));
    expect(misses.map(([t]) => t)).toEqual([]);
  });
});

describe("allergy entries with extra words still protect", () => {
  it.each([
    ["peanut allergy", "peanut"], ["dairy allergy", "dairy"], ["egg allergy", "egg"], ["lactose intolerance", "dairy"], ["gluten intolerant", "gluten"],
    ["tree nut allergy", "tree_nut"], ["no peanuts", "peanut"], ["peanut-free", "peanut"], ["severe shellfish allergy", "shellfish"],
    ["curd", "dairy"], ["butter", "dairy"], ["malai", "dairy"], ["khoya", "dairy"], ["tofu", "soy"], ["pista", "tree_nut"], ["akhrot", "tree_nut"], ["mungfali", "peanut"],
  ])("'%s' → %s", (entry, code) => {
    expect(normaliseAllergens([entry])).toContain(code);
  });
});

describe("allergy separators and medical words", () => {
  const PAIRS: [string, string, string, string][] = [["peanuts", "dairy", "peanut", "dairy"], ["eggs", "soy", "egg", "soy"], ["prawns", "wheat", "shellfish", "gluten"]];
  const SHAPES: ((a: string, b: string) => string)[] = [
    (a, b) => `allergic to ${a}/${b}`, (a, b) => `no ${a}/${b}`, (a, b) => `${a}/${b} allergy`, (a, b) => `allergic to ${a} + ${b}`,
    (a, b) => `Allergic: ${a}, ${b}`, (a, b) => `Allergic to: ${a} and ${b}`, (a, b) => `Allergy - ${a}, ${b}`, (a, b) => `allergic (${a}, ${b})`,
    (a, b) => `w/o ${a} or ${b}`, (a, b) => `lemon rice, allergic to ${a}/${b}`,
  ];
  it(`all ${PAIRS.length * SHAPES.length} sentences keep both allergens`, () => {
    const misses = PAIRS.flatMap(([a, b, ca, cb]) => SHAPES.map((s) => [s(a, b), ca, cb] as const)).filter(([t, ca, cb]) => {
      const got = limitsFromMessage(t).avoidAllergens ?? [];
      return !got.includes(ca) || !got.includes(cb);
    });
    expect(misses.map(([t]) => t)).toEqual([]);
  });
  it.each([["anaphylactic to peanuts", "peanut"], ["I'm celiac", "gluten"], ["coeliac, something for dinner", "gluten"], ["eggless biryani", "egg"], ["hold the peanuts", "peanut"], ["skip the prawns", "shellfish"]])("%s → %s", (t, code) => {
    expect(limitsFromMessage(t).avoidAllergens).toContain(code);
  });
  it("'veg or non-veg' sets no diet rule", () => {
    for (const t of ["veg/non-veg anything", "veg or non-veg is fine", "non-veg or veg, whatever"]) expect(limitsFromMessage(t).diet, t).toBeUndefined();
  });
});

import { admitsUnnamedAllergy, allergyAnswer } from "@/agent/gates";

describe("a bare answer to Genie's allergy question", () => {
  const ASKED = "Do you have any food allergies I should know about?";
  const FOODS: [string, string][] = [["peanuts", "peanut"], ["dairy", "dairy"], ["eggs", "egg"], ["shellfish", "shellfish"], ["gluten", "gluten"], ["soy", "soy"], ["cashews", "tree_nut"], ["milk", "dairy"], ["prawns", "shellfish"], ["wheat", "gluten"], ["fish", "fish"], ["sesame", "sesame"]];
  const FORMS = [(f: string) => f, (f: string) => `yes, ${f}`, (f: string) => `haan ${f}`, (f: string) => `only ${f}`, (f: string) => `${f}.`];
  it(`all ${FOODS.length * FORMS.length} answers name the allergen`, () => {
    const misses = FOODS.flatMap(([f, c]) => FORMS.map((form) => [form(f), c] as const)).filter(([t, c]) => !allergyAnswer(t, ASKED).includes(c));
    expect(misses.map(([t]) => t)).toEqual([]);
  });
  it("lists, Hinglish and Devanagari", () => {
    expect(allergyAnswer("dairy and eggs", ASKED).sort()).toEqual(["dairy", "egg"]);
    expect(allergyAnswer("doodh aur anda", ASKED).sort()).toEqual(["dairy", "egg"]);
    expect(allergyAnswer("मूंगफली", ASKED)).toEqual(["peanut"]);
  });
  it("a no, an order, or no question asked reads nothing", () => {
    for (const t of ["no", "none", "nahi", "yes", "masala dosa", "paneer tikka please"]) expect(allergyAnswer(t, ASKED), t).toEqual([]);
    expect(allergyAnswer("peanuts", "Here are some biryanis.")).toEqual([]);
  });
});

describe("an allergy admitted without the food", () => {
  it.each(["I have an allergy", "mujhe allergy hai", "my son has allergies", "I'm allergic", "we have food allergies"])("%s → held until named", (t) => {
    expect(admitsUnnamedAllergy(t)).toBe(true);
  });
  it.each(["I have a peanut allergy", "no allergies", "allergic to soy", "I'm not allergic"])("%s → not unnamed", (t) => {
    expect(admitsUnnamedAllergy(t)).toBe(false);
  });
});

describe("exclusion forms, danger phrasing, and allergies admitted mid-message", () => {
  const FOODS: [string, string][] = [["dairy", "dairy"], ["peanuts", "peanut"], ["eggs", "egg"], ["prawns", "shellfish"], ["gluten", "gluten"]];
  const FORMS = [(f: string) => `no ${f} products`, (f: string) => `without any ${f}`, (f: string) => `zero ${f}`, (f: string) => `free of ${f}`, (f: string) => `no ${f} at all`, (f: string) => `no ${f} of any kind`, (f: string) => `don't add anything with ${f}`, (f: string) => `${f} are deadly for me`, (f: string) => `${f} can kill me`, (f: string) => `I'll die if I eat ${f}`, (f: string) => `can't go near ${f}`, (f: string) => `${f} make my throat close`];
  const LEADS = ["", "paneer, ", "lemon rice, "];
  it(`all ${FOODS.length * FORMS.length * LEADS.length} sentences keep the allergen`, () => {
    const misses = LEADS.flatMap((l) => FOODS.flatMap(([f, c]) => FORMS.map((form) => [`${l}${form(f)}`, c] as const))).filter(([t, c]) => !(limitsFromMessage(t).avoidAllergens ?? []).includes(c));
    expect(misses.map(([t]) => t)).toEqual([]);
  });
  it("'heat' is never wheat, and 'the wait is deadly' is never an allergy", () => {
    expect(limitsFromMessage("I can't handle heat").avoidAllergens ?? []).toEqual([]);
    expect(limitsFromMessage("the wait is deadly, get me food").avoidAllergens ?? []).toEqual([]);
  });
  it.each(["I'm allergic btw", "I have an allergy, get me a pav bhaji", "my wife is allergic, get biryani", "I've got allergies", "allergic hoon", "I get allergies you see", "I suffer from allergies", "beta allergic hai"])("%s → held until the food is named", (t) => {
    expect(admitsUnnamedAllergy(t)).toBe(true);
    expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([]);
  });
  it("'allergic to soy, get dosa' is soy only", () => {
    expect(limitsFromMessage("allergic to soy, get dosa").avoidAllergens).toEqual(["soy"]);
  });
  it.each(["it's milk", "the allergy is peanuts", "milk only", "maybe dairy", "anda hai"])("'%s' answers 'which food?'", (t) => {
    expect(allergyAnswer(t, "Which food are you allergic to?").length).toBeGreaterThan(0);
  });
});
