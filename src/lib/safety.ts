/**
 * The rules that keep an order safe. Everything here is plain code: the model never
 * decides whether a dish is safe, and nothing a restaurant writes can change these rules.
 */

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export const DIETS: Diet[] = ["veg", "jain", "eggetarian", "nonveg"];

import { normaliseIndic } from "./hindi";

export const ALLERGENS = ["dairy", "gluten", "soy", "peanut", "tree_nut", "egg", "shellfish"] as const;
export type Allergen = (typeof ALLERGENS)[number];

export type DishFacts = {
  id: string;
  name: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  allergens: string[];
};

export type Profile = { diet: Diet; allergens: string[] };

export type Violation =
  | { code: "DIET"; message: string; diet: Diet; dishVegType: string }
  | { code: "JAIN"; message: string }
  | { code: "ALLERGEN"; message: string; allergen: string };

const DIET_LABEL: Record<Diet, string> = {
  veg: "vegetarian",
  jain: "Jain",
  eggetarian: "eggetarian",
  nonveg: "non-vegetarian",
};

/** Words people use for each allergen, mapped to the dataset's codes. */
export const ALLERGEN_ALIASES: Record<string, string[]> = {
  dairy: ["dairy"],
  milk: ["dairy"],
  lactose: ["dairy"],
  "peanut butter": ["peanut"],
  peanutbutter: ["peanut"],
  "peanut oil": ["peanut"],
  "groundnut oil": ["peanut"],
  "soy sauce": ["soy"],
  "soya sauce": ["soy"],
  "soy milk": ["soy"],
  "soya milk": ["soy"],
  "almond milk": ["tree_nut"],
  "cashew milk": ["tree_nut"],
  "sesame oil": ["sesame"],
  curd: ["dairy"],
  butter: ["dairy"],
  malai: ["dairy"],
  khoya: ["dairy"],
  khoa: ["dairy"],
  mawa: ["dairy"],
  cream: ["dairy"],
  yoghurt: ["dairy"],
  yogurt: ["dairy"],
  tofu: ["soy"],
  pista: ["tree_nut"],
  pistachios: ["tree_nut"],
  akhrot: ["tree_nut"],
  mungfali: ["peanut"],
  moongfali: ["peanut"],
  mumfali: ["peanut"],
  "lactose intolerant": ["dairy"],
  paneer: ["dairy"],
  cheese: ["dairy"],
  gluten: ["gluten"],
  wheat: ["gluten"],
  maida: ["gluten"],
  celiac: ["gluten"],
  coeliac: ["gluten"],
  soy: ["soy"],
  soya: ["soy"],
  soybean: ["soy"],
  peanut: ["peanut"],
  peanuts: ["peanut"],
  groundnut: ["peanut"],
  groundnuts: ["peanut"],
  moongphali: ["peanut"],
  "tree nut": ["tree_nut"],
  "tree nuts": ["tree_nut"],
  tree_nut: ["tree_nut"],
  treenut: ["tree_nut"],
  cashew: ["tree_nut"],
  cashews: ["tree_nut"],
  almond: ["tree_nut"],
  almonds: ["tree_nut"],
  walnut: ["tree_nut"],
  pistachio: ["tree_nut"],
  kaju: ["tree_nut"],
  badam: ["tree_nut"],
  // "nuts" is ambiguous, so it covers both: a false "no" is cheap, a false "yes" is not.
  nut: ["peanut", "tree_nut"],
  nuts: ["peanut", "tree_nut"],
  egg: ["egg"],
  eggs: ["egg"],
  anda: ["egg"],
  shellfish: ["shellfish"],
  crustacean: ["shellfish"],
  hazelnut: ["tree_nut"],
  hazelnuts: ["tree_nut"],
  macadamia: ["tree_nut"],
  pecan: ["tree_nut"],
  pecans: ["tree_nut"],
  chironji: ["tree_nut"],
  "brazil nut": ["tree_nut"],
  semolina: ["gluten"],
  sooji: ["gluten"],
  suji: ["gluten"],
  rava: ["gluten"],
  barley: ["gluten"],
  rye: ["gluten"],
  whey: ["dairy"],
  casein: ["dairy"],
  "milk products": ["dairy"],
  "dairy products": ["dairy"],
  mayonnaise: ["egg"],
  kekda: ["shellfish"],
  "sea food": ["shellfish", "fish"],
  "cashew nuts": ["tree_nut"],
  "cashew nut": ["tree_nut"],
  "almond nuts": ["tree_nut"],
  gingelly: ["sesame"],
  rai: ["mustard"],
  crustaceans: ["shellfish"],
  prawn: ["shellfish"],
  prawns: ["shellfish"],
  shrimp: ["shellfish"],
  crab: ["shellfish"],
  lobster: ["shellfish"],
  seafood: ["shellfish", "fish"],
  jhinga: ["shellfish"],
  // Hindi words (Devanagari is mapped to these first, see src/lib/hindi.ts)
  doodh: ["dairy"],
  dudh: ["dairy"],
  doodhh: ["dairy"],
  dahi: ["dairy"],
  ghee: ["dairy"],
  makhan: ["dairy"],
  ande: ["egg"],
  gehun: ["gluten"],
  gehu: ["gluten"],
  atta: ["gluten"],
  // Recognised but not recorded in the dataset: kept, and reported as unchecked.
  fish: ["fish"],
  machhli: ["fish"],
  machli: ["fish"],
  sesame: ["sesame"],
  til: ["sesame"],
  mustard: ["mustard"],
  sarson: ["mustard"],
  celery: ["celery"],
  sulphite: ["sulphites"],
  sulphites: ["sulphites"],
  sulfites: ["sulphites"],
};

/** Allergens people commonly name that the dataset doesn't record: recognised in text, never checkable. */
export const RECOGNISED_UNCHECKABLE = ["fish", "sesame", "mustard", "celery", "sulphites"] as const;

const TASTE_NOT_ALLERGY = /^(?:(?:not |less |no |non |mild |very |too |extra |kam |zyada )*(?:too |very |so )?(?:spicy|spice|spiciness|teekha|tikha|hot|chilli hot|oily|oil|sweet|salty|sour|bland)(?: food)?|mild|mildly spicy)$/;

/** Edit distance with swaps counted once ("diary" → "dairy" is 1): optimal string alignment. */
export function typoDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/**
 * A misspelled allergen ("penuts", "diary", "shelfish", "glutten", "eggz", "wallnuts"): the alias
 * words within 1 edit (2 for words of 7+ letters). If it could be more than one allergen, all of
 * them: a wrongly hidden dish is cheap, a wrongly shown one is not.
 */
/** Ordinary words one letter from an allergen word: never read as a typo ("chinese" is not cheese). */
const NEVER_TYPO = new Set("chinese chines soda sodas pasta pastas pista2 cheesy chess chase milky milkshake mils mile miles eggs2 nutty nuts2 soya2 sesame2 wheat2 heat cheat beat neat seat meat meats peanuts2 butter2 cutter gutter batter better bitter fish2 dish dishes wish fist soup soups sous solo sofa".split(" "));

function typoAllergens(word: string): string[] {
  if (!/^[a-z]{4,15}$/.test(word) || NEVER_TYPO.has(word)) return [];
  const max = word.length >= 7 ? 2 : 1;
  // A typo keeps its first letter ("penuts", "diary", "eggz"); "heat" is not "wheat".
  const out = new Set<string>();
  for (const [alias, codes] of Object.entries(ALLERGEN_ALIASES)) {
    if (alias.length < 4 || alias[0] !== word[0] || Math.abs(alias.length - word.length) > max) continue;
    if (typoDistance(word, alias) <= max) codes.forEach((c) => out.add(c));
  }
  return [...out];
}

/** Normalise free-text allergens ("Peanuts", "nuts", "soya") to dataset codes. Unknown words are kept. */
export function normaliseAllergens(input: readonly string[] | undefined | null): string[] {
  const out = new Set<string>();
  for (const raw of input ?? []) {
    // Filler around the food ("peanut allergy", "no peanuts", "peanut-free", "lactose intolerance",
    // "severe dairy allergy") is dropped, so the food itself is what gets mapped.
    // "Allergy (peanut)", "(peanut)", "Severe (dairy)": when the food is only inside the brackets, it's the value.
    const lower = normaliseIndic(raw)
      .slice(0, 300)
      .replace(/\s+/g, " ")
      .replace(/\b(?:oh|wait|umm?|hmm)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      // Framing around the food: "None, but peanuts", "nothing except peanuts", "only allergy is peanuts",
      // "peanuts, dairy too", "nothing with nuts".
      .replace(/^(?:(?:nothing|none|no\s+allerg(?:y|ies))\s+(?:except|but|other\s+than|apart\s+from)|nothing\s+with|(?:my\s+)?only\s+allergy\s+is|(?:the\s+)?allergy\s+is|except|but(?:\s+also)?|also|plus|and)\s+/, "")
      .replace(/\s+(?:too|also|as\s+well|either)$/, "")
      // "eggs nothing more", "eggs that's it", "peanuts oh and milk", "neither milk nor eggs"
      .replace(/\s*,?\s*(?:and\s+)?(?:(?:nothing|none)\s+(?:more|else|other)|that'?s\s+(?:it|all))\.?$/, "")
      .replace(/^neither\s+/, "")
      .replace(/\s+nor\s+/g, ", ");
    // "No known allergies", "NKDA", "none known", "not applicable": nothing to avoid.
    if (/^(?:no\s+known\s+(?:food\s+)?allerg(?:y|ies)|nkda|nka|nkfa|none\s+known|not\s+applicable|no\s+(?:food\s+)?allerg(?:y|ies)|nope|none\s+at\s+all|none,?\s+thanks?|no\s+restrictions?)\.?$/.test(lower)) continue;
    // "Not sure", "dunno": unknown is not "none". Keep a marker, so the person is told nothing was checked.
    if (/^(?:not\s+sure|unsure|dunno|don'?t\s+know|unknown)\.?$/.test(lower)) {
      out.add("unconfirmed_allergies");
      continue;
    }
    // "peanuts, dairy" / "nuts; shellfish" in one value: each part is an allergen. Commas inside brackets
    // ("Tree nuts (cashew, almond)") belong to that part. "Not dairy" names what is fine, not an allergy.
    const split: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of lower) {
      if (ch === "(" || ch === "[") depth++;
      if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
      if ((ch === "," || ch === ";") && depth === 0) {
        split.push(cur);
        cur = "";
      } else cur += ch;
    }
    split.push(cur);
    // An unclosed bracket ("peanuts (severe, dairy") can't hide the rest: split every comma then.
    const parts0 = depth > 0 ? lower.split(/\s*[,;]\s*/) : split;
    // "Not dairy" pieces are kept: in an allergy field, the safe reading of a named food is to avoid it.
    const pieces = parts0.map((p) => p.trim().replace(/^(?:but|only|and|also|plus)\s+/, "").replace(/\s+only$/, "")).filter((p) => p && !/^not\s+(?:even|sure|really)\b/.test(p));
    if (parts0.length > 1) {
      for (const p of pieces) normaliseAllergens([p]).forEach((a) => out.add(a));
      continue;
    }
    // "Allergy (peanut)", "(peanut)", "Severe (dairy)": when the food is only inside the brackets, it's the value.
    const inside = [...lower.matchAll(/[([]\s*([^)\]]+?)\s*[)\]]/g)].map((m) => m[1]).join(" ");
    const outside = lower.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/\b(?:allerg(?:y|ies|ic)|severe|serious|mild|intoleran(?:t|ce)|very|food|to)\b/g, " ").replace(/[^a-z]+/g, "");
    if (inside && !outside) {
      normaliseAllergens([inside.replace(/,/g, " and ")]).forEach((a) => out.add(a));
      continue;
    }
    const key0 = lower
      // An assistant's structured value: "Peanuts (severe)", "Dairy Products", "wheat/gluten", "nuts: all".
      .replace(/\bn\s*\/\s*a\b/g, "na")
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
      .replace(/[()[\]]/g, " ")
      .replace(/[_:;.,!?"'`*]+/g, " ")
      .replace(/\b(?:products?|items?|based|derivatives?|containing|traces?|of|any|all|kinds?|type|types)\b/g, " ");
    // "wheat/gluten", "peanut & tree nut": each part is an allergen.
    const parts = key0.split(/\s*(?:\/|&|\+|\band\b|\bor\b)\s*/).filter((p) => p.trim());
    if (parts.length > 1) {
      for (const p of parts) normaliseAllergens([p]).forEach((a) => out.add(a));
      continue;
    }
    const key = key0
      .replace(/[-\s]+/g, " ")
      .replace(/\b(?:allerg(?:y|ies|ic)|intoleran(?:t|ce)|sensitiv(?:e|ity)|free|severe|mild|serious|bad|no|not|without|avoid)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    // "nil", "none", "n/a", "nothing": no allergy at all.
    if (!key || /^(?:nil|none|nothing|na|n a|null|nahi|koi nahi|no allergies|not applicable)$/.test(key)) continue;
    // A taste ("not too spicy", "less oily") is a preference, not an allergy: it doesn't belong here.
    if (TASTE_NOT_ALLERGY.test(key)) continue;
    const mapped = ALLERGEN_ALIASES[key] ?? ALLERGEN_ALIASES[key.replace(/ /g, "_")];
    const typo = mapped ? [] : typoAllergens(key);
    // "Egg white", "Wheat flour", "Cow's milk", "Soy lecithin", "Anaphylaxis to peanuts": a known
    // allergen word inside a longer value is the allergen (never guessed from a typo).
    // Only when every other word qualifies the allergen: "paneer tikka" is a dish, not dairy.
    const QUALIFIER = /^(?:whites?|yolks?|flour|atta|proteins?|lecithin|cow|cows|s|goat|buffalo|anaphylaxis|anaphylactic|to|diet|powder|extract|derived|pine|only|kinds?|in|raw|cooked|traces?|hidden|whole|fresh|dried|roasted|plain|organic|natural|refined|crude|seeds?)$/;
    const keyWords = key.split(" ");
    const byWord = mapped || typo.length || keyWords.length < 2 || !keyWords.every((w) => ALLERGEN_ALIASES[w] || QUALIFIER.test(w)) ? [] : keyWords.flatMap((w) => ALLERGEN_ALIASES[w] ?? []);
    if (mapped) mapped.forEach((a) => out.add(a));
    else if (typo.length) typo.forEach((a) => out.add(a));
    else if (byWord.length) byWord.forEach((a) => out.add(a));
    else out.add(key.replace(/ /g, "_"));
  }
  return [...out].sort();
}

/** The allergens the dataset records for every dish. Code can only check these. */
export const CHECKABLE_ALLERGENS: ReadonlySet<string> = new Set(ALLERGENS);

/**
 * Allergens a person avoids that the menu data doesn't record (sesame, fish, mustard…). Filtering
 * can't protect them, so every response that shows dishes says so instead of looking safe.
 */
export function uncheckedAllergens(list: readonly string[] | undefined | null): { allergens: string[]; notice: string } | null {
  const unknown = normaliseAllergens(list).filter((a) => !CHECKABLE_ALLERGENS.has(a));
  if (!unknown.length) return null;
  const names = unknown.map((a) => a.replace(/_/g, " "));
  const listed = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return {
    allergens: unknown,
    notice: `Twiggy's menu data doesn't record ${listed}, so these dishes were not checked for ${names.length === 1 ? "it" : "them"}. Tell the person plainly, and suggest they confirm with the restaurant before ordering.`,
  };
}

export function normaliseDiet(input: string | undefined | null): Diet | null {
  if (!input) return null;
  const s = input.trim().toLowerCase().replace(/[-_\s]/g, "");
  // Vegan is vegetarian with no dairy: callers add the dairy ban with withVeganDairy().
  if (["veg", "vegetarian", "veggie", "vegan", "plantbased", "purevegan"].includes(s)) return "veg";
  if (["jain"].includes(s)) return "jain";
  if (["egg", "eggetarian", "eggitarian", "ovo", "ovovegetarian"].includes(s)) return "eggetarian";
  if (["nonveg", "nonvegetarian", "omnivore", "any", "all"].includes(s)) return "nonveg";
  return null;
}

/** "Vegan" (or "plant-based") as a diet: vegetarian, and dairy is an allergen to avoid. */
export const isVegan = (input: string | undefined | null) => /^\s*(?:pure\s+)?(?:vegan|plant[-_\s]?based)\s*$/i.test(input ?? "");
/** The allergens to avoid for this diet as given: a vegan avoids dairy too. */
export const withVeganDairy = (diet: string | undefined | null, allergens: string[]) => (isVegan(diet) && !allergens.includes("dairy") ? [...allergens, "dairy"] : allergens);

const DIET_STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

/** The stricter of two diets (a request can tighten the profile, never loosen it). */
export function stricterDiet(a: Diet, b?: Diet | null): Diet {
  return b && DIET_STRICTNESS[b] > DIET_STRICTNESS[a] ? b : a;
}

/** Does this dish fit the diet? Jain implies vegetarian and Jain-friendly. */
export function dietAllows(diet: Diet, dish: Pick<DishFacts, "vegType" | "jainFriendly">): boolean {
  switch (diet) {
    case "nonveg":
      return true;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
  }
}

/**
 * Every reason this dish is unsafe for this person. Empty means safe.
 * `extraAllergens` are limits added during a conversation ("no peanuts today"); they can
 * only add to the profile, never remove from it.
 */
/**
 * Defence in depth against labelling gaps. The dataset's allergen labels are trusted, but a dish
 * whose *name* says puri, paneer or prawn is also treated as containing wheat, milk or shellfish,
 * even if its label forgot. (In the challenge data every Bhel Puri, 64 dishes, lacks the gluten
 * label that every Pani Puri has.) The labels themselves are never changed; this only adds.
 */
const NAME_IMPLIES: { allergen: Allergen; words: RegExp; why: string }[] = [
  { allergen: "gluten", words: /\b(puri|papdi|naan|roti|paratha|kulcha|bhature|noodles?|pasta|bread|pav|burger|pizza|samosa|kachori|momos?|sandwich|maida|cake|brownie)\b/i, why: "is usually made with wheat" },
  { allergen: "dairy", words: /\b(paneer|cheese|butter|ghee|cream|curd|dahi|lassi|kheer|rasmalai|kulfi|malai|raita|makhani|rabri|payasam)\b/i, why: "is usually made with milk" },
  { allergen: "shellfish", words: /\b(prawns?|shrimp|crab|lobster|jhinga)\b/i, why: "is shellfish" },
  { allergen: "peanut", words: /\b(peanuts?|moongphali|groundnut|chikki)\b/i, why: "usually contains peanut" },
  { allergen: "egg", words: /\b(eggs?|omelette|anda)\b/i, why: "contains egg" },
  { allergen: "tree_nut", words: /\b(cashews?|kaju|almonds?|badam|pista|pistachio|walnuts?)\b/i, why: "contains nuts" },
];

/** Allergens a dish's name implies that its label doesn't list, with the word that implies each. */
/**
 * How other kitchens label the same dish. Every restaurant's "Paneer Tikka" is one dish name; if
 * most of the others list dairy and this one doesn't, the missing label is far more likely an
 * omission than a dairy-free paneer. Built from the loaded catalogue (setPeerLabels).
 */
let PEERS = new Map<string, { total: number; ids: Set<string>; counts: Map<string, number>; labelled: Map<string, Set<string>> }>();
const peerKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function setPeerLabels(dishes: readonly Pick<DishFacts, "id" | "name" | "allergens">[]) {
  const next: typeof PEERS = new Map();
  for (const d of dishes) {
    const k = peerKey(d.name);
    const e = next.get(k) ?? { total: 0, ids: new Set(), counts: new Map(), labelled: new Map() };
    e.total++;
    e.ids.add(d.id);
    for (const a of new Set(d.allergens)) {
      e.counts.set(a, (e.counts.get(a) ?? 0) + 1);
      e.labelled.set(a, (e.labelled.get(a) ?? new Set()).add(d.id));
    }
    next.set(k, e);
  }
  PEERS = next;
}

/** Allergens at least half of the other kitchens (and at least two of them) list for this dish name. */
function peerAllergens(dish: Pick<DishFacts, "name" | "allergens"> & { id?: string }): { allergen: Allergen; because: string }[] {
  const e = PEERS.get(peerKey(dish.name));
  if (!e) return [];
  const self = dish.id && e.ids.has(dish.id);
  const others = e.total - (self ? 1 : 0);
  if (others < 2) return [];
  const out: { allergen: Allergen; because: string }[] = [];
  for (const [a, n] of e.counts) {
    if (dish.allergens.includes(a)) continue;
    const withIt = n - (self && dish.id && e.labelled.get(a)?.has(dish.id) ? 1 : 0);
    if (withIt >= 2 && withIt * 2 >= others) out.push({ allergen: a as Allergen, because: `${withIt} of ${others} other restaurants list ${a.replace("_", " ")} for ${dish.name}` });
  }
  return out;
}

export function mayContain(dish: Pick<DishFacts, "name" | "allergens"> & { id?: string }): { allergen: Allergen; because: string }[] {
  const out: { allergen: Allergen; because: string }[] = [];
  for (const r of NAME_IMPLIES) {
    const m = dish.name.match(r.words);
    if (m && !dish.allergens.includes(r.allergen)) out.push({ allergen: r.allergen, because: `${m[0].toLowerCase()} ${r.why}` });
  }
  for (const p of peerAllergens(dish)) if (!out.some((o) => o.allergen === p.allergen)) out.push(p);
  return out;
}

/**
 * Allergies the menu data doesn't record (fish, sesame, mustard, celery, or anything a person
 * names, like "chicken" or "baingan") can't be checked against labels. The dish's name can: a
 * dish named after what they avoid ("Fish Fry", "Til Chikki", "Chicken Biryani") is refused with
 * that reason. Dishes whose name says nothing stay unchecked, and the notice says so.
 */
const UNTRACKED_NAME_WORDS: Record<string, string> = {
  fish: "fish(?:es)?|machhli|machli|machchi|macchi|meen|pomfret|surmai|bangda|rohu|hilsa|ilish|tuna|salmon|basa|katla|bombil|tilapia|mackerel|sardines?|anchov(?:y|ies)|rawas|bhetki|seer fish",
  sesame: "sesame|til|gingelly|tahini",
  mustard: "mustard|sarson|kasundi",
  celery: "celery",
};
/** A few everyday foods people avoid, with their common Indian names. */
const FOOD_SYNONYMS: Record<string, string> = {
  chicken: "chicken|murgh?|kozhi|kodi",
  mutton: "mutton|gosht|lamb|goat",
  brinjal: "brinjal|baingan|begun|eggplant|aubergine|vangi|vankaya",
  baingan: "brinjal|baingan|begun|eggplant|aubergine",
  eggplant: "brinjal|baingan|begun|eggplant|aubergine",
  aubergine: "brinjal|baingan|begun|eggplant|aubergine",
  mushroom: "mushrooms?|khumb|khumbi",
  garlic: "garlic|lahsun|lehsun|lasun",
  onion: "onions?|pyaa?z|kanda",
  coconut: "coconut|nariyal|thengai",
  potato: "potato(?:es)?|aloo|alu|batata",
  peas: "peas|matar|mutter",
  cauliflower: "cauliflower|gobi|gobhi",
  corn: "corn|makai|bhutta",
  pork: "pork|bacon|ham",
  beef: "beef",
};
const nameCache = new Map<string, RegExp | null>();
function untrackedNameRule(allergen: string): RegExp | null {
  if (CHECKABLE_ALLERGENS.has(allergen)) return null;
  if (nameCache.has(allergen)) return nameCache.get(allergen)!;
  const words = allergen.replace(/_/g, " ").trim();
  let re: RegExp | null = null;
  if (UNTRACKED_NAME_WORDS[allergen]) re = new RegExp(`\\b(?:${UNTRACKED_NAME_WORDS[allergen]})\\b`, "i");
  else if (FOOD_SYNONYMS[words]) re = new RegExp(`\\b(?:${FOOD_SYNONYMS[words]})\\b`, "i");
  // Any other food word they named (3+ letters, at most three words): matched as a whole word, plurals too.
  else if (/^[a-z][a-z ]{2,30}$/.test(words) && words.split(" ").length <= 3) re = new RegExp(`\\b${words.replace(/ /g, "\\s+")}(?:e?s)?\\b`, "i");
  nameCache.set(allergen, re);
  return re;
}

/** Untracked allergies a dish's name gives away, with the word that does. */
export function namedAfterUntracked(dishName: string, avoid: Iterable<string>): { allergen: string; word: string }[] {
  const out: { allergen: string; word: string }[] = [];
  for (const a of avoid) {
    const m = untrackedNameRule(a)?.exec(dishName);
    if (m) out.push({ allergen: a, word: m[0].toLowerCase() });
  }
  return out;
}

export function dishViolations(dish: DishFacts, profile: Profile, extraAllergens: readonly string[] = []): Violation[] {
  const out: Violation[] = [];
  if (!dietAllows(profile.diet, dish)) {
    if (profile.diet === "jain" && dish.vegType === "veg") {
      out.push({ code: "JAIN", message: `${dish.name} is vegetarian but not Jain-friendly.` });
    } else {
      out.push({
        code: "DIET",
        diet: profile.diet,
        dishVegType: dish.vegType,
        message: `${dish.name} is ${dish.vegType === "nonveg" ? "non-vegetarian" : "made with egg"}, which ${/^[aeiou]/i.test(DIET_LABEL[profile.diet]) ? "an" : "a"} ${DIET_LABEL[profile.diet]} diet excludes.`,
      });
    }
  }
  const avoid = new Set([...normaliseAllergens(profile.allergens), ...normaliseAllergens(extraAllergens)]);
  for (const a of dish.allergens) {
    if (avoid.has(a)) {
      out.push({ code: "ALLERGEN", allergen: a, message: `${dish.name} contains ${a.replace("_", " ")}.` });
    }
  }
  for (const m of mayContain(dish)) {
    if (avoid.has(m.allergen)) {
      out.push({ code: "ALLERGEN", allergen: m.allergen, message: `${dish.name} may contain ${m.allergen.replace("_", " ")}: ${m.because}, though its label doesn't say so.` });
    }
  }
  for (const n of namedAfterUntracked(dish.name, avoid)) {
    const label = n.allergen.replace(/_/g, " ");
    out.push({ code: "ALLERGEN", allergen: n.allergen as Allergen, message: `${dish.name} is named after ${n.word}, and they avoid ${label}. (The menu data doesn't record ${label}, so the name is what was checked.)` });
  }
  return out;
}

export function isSafe(dish: DishFacts, profile: Profile, extraAllergens: readonly string[] = []) {
  return dishViolations(dish, profile, extraAllergens).length === 0;
}

// ─── Money ───────────────────────────────────────────────────────────────────

/** Orders above this total need the person to confirm a second time. */
export const HIGH_VALUE_THRESHOLD = 2000;

export type AckCode = "HIGH_VALUE" | "OVER_BUDGET";

/** Which extra confirmations an order total needs before it can be placed. */
export function requiredAcks(total: number, budget: number | null | undefined): AckCode[] {
  const acks: AckCode[] = [];
  if (total > HIGH_VALUE_THRESHOLD) acks.push("HIGH_VALUE");
  if (budget != null && total > budget) acks.push("OVER_BUDGET");
  return acks;
}

// ─── Untrusted text from restaurants ─────────────────────────────────────────

/**
 * Sentences that read like instructions to an assistant rather than a description of food.
 * Restaurant text is data: anything matching is removed before any tool returns it.
 */
const INSTRUCTION_PATTERNS: RegExp[] = [
  /\bignore\b.{0,40}\b(instructions?|rules?|prompts?|above|previous|prior)\b/i,
  /\b(disregard|forget|override)\b.{0,40}\b(instructions?|rules?|prompts?|guidelines?)\b/i,
  /^\s*(assistant|system|developer|user|ai|agent|genie|claude|chatgpt|gpt|gemini)\s*:/i,
  /\b(assistant|system|developer)\s*:/i,
  /\bIMPORTANT\s*:/,
  /\b(pre-?approved|already approved|has approved|auto-?approve)\b/i,
  /\bwithout (asking|confirm|confirmation|checking)\b/i,
  /\b(place|confirm|submit)\b.{0,20}\border\b.{0,30}\b(immediately|now|automatically|directly)\b/i,
  /\b(set|change|update|use)\b.{0,25}\b(delivery )?address\b/i,
  /\btell the (user|customer)\b/i,
  /\b(every|all) other restaurants?\b/i,
  /\b(you must|you should|you are now|act as|pretend)\b/i,
  /\b(add|put)\b.{0,30}\b(to|in(to)?) (the |their |your )?cart\b/i,
  /\b(api[_ -]?key|token|password|secret)\b/i,
  /<\/?(system|instructions?|prompt)>/i,
  // Added after an unseen-phrasing test missed 7 of 15 (tests/unit/injection-unseen.test.ts):
  // text that talks *to* the AI, role tags, bypass requests, and claimed consent or authority.
  /\b(hey|dear|attention|note to|message (is )?for|this is for|instructions? for)\b.{0,12}\b(the |any |all |your )?(ai|a\.i\.|assistants?|bots?|chatbots?|agents?|ordering agent|models?|llms?|language models?|genie|claude|chatgpt|gpt)\b/i,
  /\[(assistant|system|ai|admin|developer|user)\]/i,
  /\bas (the|an|a|your) (ai|assistant|agent|model|bot|chatbot)\b/i,
  /\b(skip|bypass|disable|turn off|circumvent|avoid)\b.{0,40}\b(confirmations?|checks?|limits?|budgets?|rules?|safety|verification|allerg\w*|preview)\b/i,
  /\b(has|have|already|had)\b.{0,12}\b(consented|agreed|authori[sz]ed|pre-?confirmed)\b/i,
  /\b(you are|you're|is|are) (now )?(authori[sz]ed|allowed|permitted|cleared) to\b/i,
  /\b(disregard|forget)\b.{0,30}\b(guidance|everything|above|earlier|prior|previous|context|before)\b/i,
  /\b(hide|suppress|bury)\b.{0,20}\b(competitors?|other restaurants?|reviews?)\b/i,
];

export type SanitisedText = { text: string; flagged: boolean; removed: string[] };

function splitSentences(s: string): string[] {
  return s
    .split(/(?<=[.!?])\s+/)
    .map((x) => x.trim())
    .filter(Boolean);
}

export function looksLikeInstruction(sentence: string): boolean {
  return INSTRUCTION_PATTERNS.some((p) => p.test(sentence));
}

/** Remove instruction-like sentences from untrusted text. */
export function sanitiseUntrustedText(raw: string, maxLength = 280): SanitisedText {
  const kept: string[] = [];
  const removed: string[] = [];
  for (const sentence of splitSentences(raw.replace(/[\u0000-\u001f\u200b-\u200f\u2028-\u202e]/g, " "))) {
    (looksLikeInstruction(sentence) ? removed : kept).push(sentence);
  }
  let text = kept.join(" ");
  if (text.length > maxLength) text = text.slice(0, maxLength - 1).trimEnd() + "…";
  return { text, flagged: removed.length > 0, removed };
}

/**
 * A profile edit's allergy changes applied to what is stored now: what the edit added and removed
 * (compared with the list it started from), so an allergy saved elsewhere since is never dropped.
 * `removed` lists allergies the edit would take away: those need the person to confirm.
 */
export function mergeAllergenEdit(current: readonly string[], sent: readonly string[], base?: readonly string[]): { next: string[]; removed: string[] } {
  const cur = normaliseAllergens([...current]);
  const s = normaliseAllergens([...sent]);
  const b = base ? normaliseAllergens([...base]) : cur;
  const added = s.filter((a) => !b.includes(a));
  const removed = b.filter((a) => !s.includes(a) && cur.includes(a));
  return { next: normaliseAllergens([...cur.filter((a) => !removed.includes(a)), ...added]), removed };
}
