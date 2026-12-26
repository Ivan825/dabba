import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { headcount, limitsFromMessage, limitsFromTurn, referencedOption, relativeQuantity } from "@/agent/gates";
import { defaultAddress, type City } from "@/lib/geo";

process.env.GENIE_MODEL_READER = "0";
afterAll(async () => {
  await pool.end();
});
type R = { exact_matches?: number; not_on_any_menu?: string[]; restaurants: { top_dishes: { name: string }[] }[] };
const search = async (q: string, city: City) => (await searchRestaurants({ diet: "nonveg", allergens: [], address: defaultAddress(city) } as never, { query: q, limit: 4 } as never)) as unknown as R;
const so = (t: string) => [...(limitsFromMessage(t).avoidAllergens ?? [])].sort();

/** The worst kind of miss: a dish no menu has, next to a word that does name a dish, must still be reported. */
describe("a missing dish is never passed off as found", () => {
  it.each([
    ["fish burger", "Delhi", "burger"], ["egg sandwich", "Delhi", "sandwich"], ["butter chicken pizza", "Delhi", "pizza"], ["chicken shawarma roll", "Delhi", "shawarma"], ["fried momos", "Delhi", "momos"],
    ["mutton mandi", "Hyderabad", "mandi"], ["mutton haleem", "Hyderabad", "haleem"], ["aloo gobi", "Delhi", "gobi"], ["misal pav", "Pune", "misal"], ["neer dosa", "Bengaluru", "neer"], ["egg bhurji", "Mumbai", "bhurji"], ["shrimp tempura", "Mumbai", "tempura"],
  ] as const)("%s (%s) reports %s", async (q, c, w) => {
    const r = await search(q, c);
    expect(r.not_on_any_menu).toContain(w);
    expect(r.exact_matches).toBe(0);
  });
  it.each([["butter chicken and momos", "Delhi", "momos"], ["pav bhaji and lassi", "Mumbai", "lassi"], ["biryani and raita", "Hyderabad", "raita"], ["idli and pongal", "Chennai", "pongal"]] as const)("'%s': the found one counts, the missing one is named", async (q, c, w) => {
    const r = await search(q, c);
    expect(r.not_on_any_menu).toContain(w);
    expect(r.exact_matches).toBeGreaterThan(0);
  });
  it.each([["kathi roll no mayo", "Delhi", "Kathi Roll"], ["north indian chicken", "Bengaluru", "Butter Chicken"], ["chilli paneer mein chilli mat daalna", "Delhi", "Chilli Paneer"], ["chole bhature mat daalna", "Delhi", "Chole Bhature"]] as const)("%s still finds %s", async (q, c, d) => {
    expect((await search(q, c)).restaurants[0]?.top_dishes[0]?.name).toContain(d);
  });
});

describe("dish words are not allergies, and follow-up orders are not allergies", () => {
  it.each(["allergic to peanuts egg fried rice", "allergic to peanuts soy chaap", "allergic to peanuts fish fingers", "allergic to peanuts milk tea", "allergic to peanuts prawn fried rice"])("%s → peanut only", (t) => expect(so(t)).toEqual(["peanut"]));
  it.each(["also paneer", "and paneer", "paneer bhi", "curd too", "and fish", "fish bhi", "also egg", "egg too", "also prawns", "kaju bhi", "and soya", "no mayo", "without mayo please"])("'%s' after 'anything else?' sets no allergy", (t) => expect(limitsFromTurn(t, "Added Veg Thali. Anything else?").avoidAllergens ?? []).toEqual([]));
  it.each([["no egg no dairy no peanut chikki", ["dairy", "egg", "peanut"]], ["also dairy", ["dairy"]], ["doodh bhi nahi", ["dairy"]], ["anda bhi nahi", ["egg"]]] as const)("%s → %j", (t, want) => expect(so(t)).toEqual([...want]));
  it.each([["- peanuts\n- egg fried rice", ["peanut"]], ["peanuts and also fish fry for dinner", ["peanut"]]] as const)("the allergen part of a mixed answer counts: %j", (t, want) => expect(limitsFromTurn(t, "Any food allergies?").avoidAllergens).toEqual([...want]));
});

describe("quantities, people and picks", () => {
  it.each(["2 more minutes", "give me 2 more mins", "2 more days", "5 more rupees", "2 more people are coming", "2 aur log", "2 extra spicy", "2 more?"])("'%s' doesn't change a dish's quantity", (t) => expect(relativeQuantity(t, 1)).toBeUndefined());
  it("'4 + 2 people' is 6", () => expect(headcount("4 + 2 people")).toBe(6));
  it("'pizza + coke' is no headcount", () => expect(headcount("pizza + coke")).toBeUndefined());
  const reply = "Options: 1. Masala Dosa ₹120, 2. Idli Sambar ₹80, 3. Medu Vada ₹90.";
  it.each(["not the first and second", "first and second were bad", "the first two days"])("'%s' picks nothing", (t) => expect(referencedOption(t, reply, ["Masala Dosa", "Idli Sambar", "Medu Vada"])?.names.length ?? 0).toBeLessThan(2));
});
