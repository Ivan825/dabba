import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { defaultAddress, type City } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

type R = { exact_matches?: number; not_on_any_menu?: string[]; not_sold_here_but_in?: unknown; note: string; restaurants: { top_dishes: { name: string }[] }[] };
const search = async (q: string, city: City, extra: Record<string, unknown> = {}, diet = "nonveg") => (await searchRestaurants({ diet, allergens: [], address: defaultAddress(city) } as never, { query: q, limit: 4, ...extra } as never)) as unknown as R;
const top = (r: R) => r.restaurants[0]?.top_dishes[0]?.name ?? "";

describe("everyday words around a named dish are not missing dishes", () => {
  it.each([["Pav Bhaji asap please, im starving", "Mumbai"], ["crispy vada pav", "Mumbai"], ["punjabi butter chicken", "Delhi"], ["best deal on butter chicken", "Delhi"], ["masala dosa somewhere similar in town", "Bengaluru"], ["birthday biryani", "Hyderabad"], ["proper dal makhani", "Delhi"]] as const)("%s (%s)", async (q, c) => {
    const r = await search(q, c);
    expect(r.not_on_any_menu ?? []).toEqual([]);
    expect(r.exact_matches).toBeGreaterThan(0);
  });
  it.each([["veg momos", "Bengaluru", "momos"], ["chicken momos", "Delhi", "momos"], ["dragon chicken", "Delhi", "dragon"], ["chicken mandi", "Hyderabad", "mandi"]] as const)("a real missing food is still reported: %s", async (q, c, w) => expect((await search(q, c)).not_on_any_menu).toContain(w));
});

describe("several items: the one that exists is found, the missing one is named", () => {
  it("masala dosa and filter coffee", async () => {
    const r = await search("masala dosa and filter coffee", "Bengaluru");
    expect(r.exact_matches).toBeGreaterThan(0);
    expect(r.not_on_any_menu).toEqual(expect.arrayContaining(["coffee"]));
    expect(r.note).toMatch(/on no menu.*the rest was found/);
  });
  it("Pav Bhaji aur ek lassi", async () => expect((await search("Pav Bhaji aur ek lassi", "Mumbai")).exact_matches).toBeGreaterThan(0));
});

describe("common spellings, regional names and Devanagari", () => {
  it.each([["vadapav", "Mumbai", "Vada Pav"], ["pavbhaji", "Mumbai", "Pav Bhaji"], ["gulabjamun", "Delhi", "Gulab Jamun"], ["bhelpuri", "Mumbai", "Bhel Puri"], ["golgappe", "Delhi", "Pani Puri"], ["chowmein", "Delhi", "Hakka Noodles"], ["szechuan fried rice", "Delhi", "Schezwan Fried Rice"], ["chicken frankie", "Mumbai", "Kathi Roll"], ["shrimp curry", "Mumbai", "Prawn Curry"], ["chicken makhani", "Delhi", "Butter Chicken"], ["मंचूरियन", "Delhi", "Manchurian"], ["दाबेली", "Mumbai", "Dabeli"], ["चिली पनीर", "Delhi", "Chilli Paneer"], ["लेमन राइस", "Chennai", "Lemon Rice"]] as const)("%s → %s", async (q, c, dish) => {
    const r = await search(q, c);
    expect(r.not_on_any_menu ?? []).toEqual([]);
    expect(top(r)).toContain(dish);
  });
  it.each(["something sweet", "sweets", "mithai"])("%s finds desserts and calls nothing missing", async (q) => {
    const r = await search(q, "Delhi");
    expect(r.not_on_any_menu ?? []).toEqual([]);
    expect(r.note).not.toMatch(/No dish called/);
  });
});

describe("ranking and cuisine words", () => {
  it("cheapest Schezwan Fried Rice lists the dish first", async () => expect(top(await search("cheap Schezwan Fried Rice", "Delhi", { sort: "price" }))).toContain("Schezwan Fried Rice"));
  it("fastest Butter Chicken lists the dish first", async () => expect(top(await search("Butter Chicken fast", "Delhi", { sort: "eta" }))).toContain("Butter Chicken"));
  it.each([["south indian biryani", "Chennai"], ["north indian paneer", "Hyderabad"]] as const)("'%s' in %s describes the dish; it doesn't filter kitchens", async (q, c) => {
    const r = await search(q, c);
    expect(r.exact_matches).toBeGreaterThan(0);
    expect(r.not_sold_here_but_in).toBeUndefined();
  });
  it("a dish sold here but hidden by diet is never 'only sold elsewhere'", async () => expect((await search("prawn curry", "Mumbai", {}, "veg")).not_sold_here_but_in).toBeUndefined());
});
