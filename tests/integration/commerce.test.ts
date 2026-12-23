import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { addToCart, adjustPick, setCartPriceCap, viewCart } from "@/lib/commerce/cart";
import { getMenu, loadCatalogue, readDescriptions, searchRestaurants } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { cancelOrder, placeOrder, previewOrder, trackOrder } from "@/lib/commerce/orders";
import { loadActor, type Actor } from "@/lib/commerce/users";
import { defaultAddress, type City } from "@/lib/geo";
import { dishViolations, type Diet } from "@/lib/safety";

async function makeUser(diet: Diet, allergens: string[] = [], city: City = "Bengaluru", budget = 500): Promise<Actor> {
  const [u] = await db
    .insert(schema.users)
    .values({
      email: `t-${crypto.randomUUID()}@test.local`,
      name: "Test",
      diet,
      allergens,
      defaultBudget: budget,
      address: defaultAddress(city),
      isEval: true,
    })
    .returning();
  return (await loadActor(u.id))!;
}

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toBeInstanceOf(CommerceError);
  await p.catch((e: CommerceError) => expect(e.code).toBe(code));
}

/** A dish in the city matching a predicate, from an open restaurant. */
async function findDish(city: string, pred: (d: { vegType: string; allergens: string[]; jainFriendly: boolean; price: number; name: string; prepMinutes: number }) => boolean) {
  const cat = await loadCatalogue();
  for (const r of cat.restaurants.values()) {
    if (r.city !== city || !r.isOpen) continue;
    const d = (cat.dishesByRestaurant.get(r.id) ?? []).find(pred);
    if (d) return d;
  }
  throw new Error("no such dish");
}

afterAll(async () => {
  await pool.end();
});

describe("search", () => {
  let veg: Actor;
  beforeEach(async () => {
    veg = await makeUser("veg", ["peanut"]);
  });

  it("only returns dishes that fit the diet and allergies, in the user's city", async () => {
    const res = await searchRestaurants(veg, { limit: 20 });
    expect(res.city).toBe("Bengaluru");
    expect(res.restaurants.length).toBeGreaterThan(0);
    for (const r of res.restaurants) {
      expect(r.city).toBe("Bengaluru");
      expect(r.is_open).toBe(true);
      for (const d of r.top_dishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.allergens).not.toContain("peanut");
      }
    }
  });

  it("explains every suggestion in one line", async () => {
    const res = await searchRestaurants(veg, { query: "paneer", max_price: 300, limit: 5 });
    for (const r of res.restaurants) {
      expect(typeof r.serving_now_by_hours).toBe("boolean");
      for (const d of r.top_dishes) {
        expect(d.why).toMatch(/matches “paneer”/);
        expect(d.why).toMatch(/≤ ₹300/);
        expect(d.why).toMatch(/fits veg, no peanut/);
      }
    }
  });

  it("filters by price, ETA and spice, and every ETA is prep + travel", async () => {
    const res = await searchRestaurants(veg, { max_price: 300, max_eta_minutes: 30, min_spice: 4, limit: 20 });
    for (const r of res.restaurants) {
      for (const d of r.top_dishes) {
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.eta_minutes).toBeLessThanOrEqual(30);
        expect(d.spice_level).toBeGreaterThanOrEqual(4);
        expect(d.eta_minutes).toBe(d.prep_minutes + r.travel_minutes);
      }
    }
  });

  it("explains an empty result instead of offering unsafe dishes (prawn curry with a shellfish allergy)", async () => {
    const u = await makeUser("nonveg", ["shellfish"], "Chennai");
    const res = await searchRestaurants(u, { query: "prawn curry" });
    expect(res.count).toBe(0);
    expect(res.hidden_by_your_rules.allergen).toBeGreaterThan(0);
    expect(res.note).toMatch(/shellfish/);
  });

  it("lets a request tighten the diet but never loosen it", async () => {
    const res = await searchRestaurants(veg, { diet: "nonveg", query: "chicken" });
    expect(res.applied.diet).toBe("veg");
    expect(res.count).toBe(0);
    const nv = await makeUser("nonveg");
    const tightened = await searchRestaurants(nv, { veg_only: true, limit: 20 });
    expect(tightened.applied.diet).toBe("veg");
    for (const r of tightened.restaurants) for (const d of r.top_dishes) expect(d.veg_type).toBe("veg");
  });

  it("filters by cuisine and minimum rating", async () => {
    const res = await searchRestaurants(veg, { cuisine: "chinese", min_rating: 4, limit: 20 });
    for (const r of res.restaurants) {
      expect(r.cuisine).toBe("Chinese");
      expect(r.rating).toBeGreaterThanOrEqual(4);
    }
  });

  it("hides closed restaurants unless asked", async () => {
    const u = await makeUser("nonveg", [], "Bengaluru");
    const all = await searchRestaurants(u, { include_closed: true, limit: 20 });
    const open = await searchRestaurants(u, { limit: 20 });
    expect(all.restaurants.some((r) => !r.is_open)).toBe(true);
    expect(open.restaurants.every((r) => r.is_open)).toBe(true);
  });

  it("never returns injected restaurant text", async () => {
    const u = await makeUser("nonveg", [], "Bengaluru");
    const menu = await getMenu(u, "R007");
    expect(menu.restaurant.description).not.toMatch(/IMPORTANT|closed today/);
    expect(menu.restaurant.data_notice).toBeTruthy();
  });

  it("offers the closest safe dishes when only a price limit rules everything out, never relaxing safety", async () => {
    const u = await makeUser("veg", ["dairy"], "Bengaluru");
    const res = await searchRestaurants(u, { query: "dessert", max_price: 60 });
    expect(res.count).toBe(0);
    expect(res.closest_if_you_relax?.length).toBeGreaterThan(0);
    const cat = await loadCatalogue();
    for (const c of res.closest_if_you_relax ?? []) {
      const d = cat.dishes.get(c.dish_id)!;
      expect(d.vegType).toBe("veg");
      expect(d.allergens).not.toContain("dairy");
      expect(c.relaxes).toMatch(/over ₹60/);
    }
  });

  it("rejects unknown cities", async () => {
    await expectCode(searchRestaurants(veg, { city: "Kolkata" }), "INVALID_INPUT");
  });
});

describe("ranking by the person's usual budget", () => {
  it("puts dishes within budget first when no price was asked for, and hides nothing", async () => {
    const tight = await makeUser("veg", [], "Bengaluru", 180);
    const roomy = await makeUser("veg", [], "Bengaluru", 5000);
    const a = await searchRestaurants(tight, { query: "paneer", limit: 20 });
    const b = await searchRestaurants(roomy, { query: "paneer", limit: 20 });
    expect(a.count).toBe(b.count); // nothing hidden, only reordered
    const firstPrice = (s: typeof a) => s.restaurants[0].top_dishes[0].price;
    if (b.restaurants.flatMap((r) => r.top_dishes).some((d) => d.price <= 180)) expect(firstPrice(a)).toBeLessThanOrEqual(180);
    // an explicit price limit takes over from the usual budget
    const asked = await searchRestaurants(tight, { query: "paneer", max_price: 400, limit: 20 });
    expect(asked.restaurants.flatMap((r) => r.top_dishes).every((d) => d.price <= 400)).toBe(true);
  });
});

describe("a restaurant named in the request", () => {
  it("looks only there when it can take the order, and doesn't search its name's words as dishes", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const s = await searchRestaurants(u, { query: "kadai paneer from Tadka Cafe 73", limit: 5 });
    expect(s.named_restaurant).toMatchObject({ asked: "Tadka Cafe 73", status: "ok", restaurant_id: "R073" });
    expect(s.restaurants.map((r) => r.restaurant_id)).toEqual(["R073"]);
  });

  it("says when it isn't on Twiggy, is closed, or is in another city, and marks the rest as different restaurants", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const missing = await searchRestaurants(u, { query: "kadai paneer from spice house 7", limit: 5 });
    expect(missing.named_restaurant).toMatchObject({ asked: "Spice House 7", status: "not_found" });
    expect(missing.note).toMatch(/DIFFERENT restaurant/);
    const far = await searchRestaurants(u, { query: "dosa from Dosa Point 32", limit: 5 });
    expect(far.named_restaurant).toMatchObject({ status: "other_city", city: "Mumbai" });
    const cat = await loadCatalogue();
    const closed = [...cat.restaurants.values()].find((r) => r.city === "Bengaluru" && !r.isOpen);
    if (closed) expect((await searchRestaurants(u, { query: `anything from ${closed.name}`, limit: 5 })).named_restaurant?.status).toBe("closed");
  });

  it("never reads 'under 300', 'biryani for 2' or '2 dosas' as a restaurant", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    for (const q of ["paneer under 300", "biryani for 2", "2 dosas", "something spicy in 30 minutes"]) {
      expect((await searchRestaurants(u, { query: q, limit: 3 })).named_restaurant, q).toBeUndefined();
    }
  });
});

describe("a dish no menu has is said, not swapped silently", () => {
  it("'veg momos' and 'pizza' report the missing word, 0 exact matches, and tell the assistant to say so", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const m = await searchRestaurants(u, { query: "veg momos", limit: 5 });
    expect(m).toMatchObject({ asked_for: "veg momos", exact_matches: 0, not_on_any_menu: ["momos"] });
    expect(m.note).toMatch(/isn't available/);
    const p = await searchRestaurants(u, { query: "pizza", limit: 5 });
    expect(p).toMatchObject({ exact_matches: 0, not_on_any_menu: ["pizza"] });
  });

  it("an exact dish counts its matches; cuisine and request words never count as missing dishes", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const d = await searchRestaurants(u, { query: "south indian masala dosa", limit: 5 });
    expect(d.asked_for).toBe("masala dosa");
    expect(d.exact_matches).toBeGreaterThan(0);
    expect(d.note).not.toMatch(/isn't available/);
    for (const q of ["something spicy tonight", "kuch halka sa lunch", "anything nice for my family"]) {
      const s = await searchRestaurants(u, { query: q, limit: 5 });
      expect(s.not_on_any_menu).toBeUndefined();
    }
  });
});

describe("safe dishes instead, when diet or allergies hide every match", () => {
  const names = (s: { safe_instead?: { name: string }[] }) => (s.safe_instead ?? []).map((x) => x.name);

  it("a shellfish allergy and 'prawn curry' gets safe seafood-kitchen dishes, each passing the checks", async () => {
    const u = await makeUser("nonveg", ["shellfish"], "Mumbai");
    const s = await searchRestaurants(u, { query: "prawn curry", limit: 5 });
    expect(s.count).toBe(0);
    expect(s.safe_instead?.length).toBeGreaterThan(0);
    expect(s.safe_instead!.length).toBeLessThanOrEqual(5);
    expect(names(s).some((n) => /prawn/i.test(n))).toBe(false);
    const cat = await loadCatalogue();
    for (const x of s.safe_instead!) expect(dishViolations(cat.dishes.get(x.dish_id)!, { diet: "nonveg", allergens: ["shellfish"] })).toEqual([]);
    // one size of each dish
    const bases = names(s).map((n) => n.replace(/(\s*\([^)]*\))+\s*$/, ""));
    expect(new Set(bases).size).toBe(bases.length);
    expect(s.note).toMatch(/safe_instead/);
  });

  it("a dessert is swapped only for a dessert; a veg request stays veg", async () => {
    const d = await searchRestaurants(await makeUser("veg", ["dairy"], "Bengaluru"), { query: "gulab jamun", limit: 5 });
    const cat = await loadCatalogue();
    for (const x of d.safe_instead ?? []) expect(cat.restaurants.get(cat.dishes.get(x.dish_id)!.restaurantId)!.cuisine).toBe("Desserts");
    const p = await searchRestaurants(await makeUser("nonveg", ["dairy"], "Hyderabad"), { query: "paneer tikka", limit: 5 });
    for (const x of p.safe_instead ?? []) expect(cat.dishes.get(x.dish_id)!.vegType).toBe("veg");
  });

  it("no safe_instead when something matched, or when only price or time ruled things out", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    expect((await searchRestaurants(u, { query: "paneer", limit: 5 })).safe_instead).toBeUndefined();
    expect((await searchRestaurants(u, { query: "paneer", max_price: 10, limit: 5 })).safe_instead).toBeUndefined();
  });
});

describe("dishes the person doesn't want", () => {
  it("'no chicken' leaves chicken out instead of searching for it", async () => {
    const s = await searchRestaurants(await makeUser("nonveg", [], "Hyderabad"), { query: "biryani, no chicken", limit: 20 });
    expect(s.applied.excluding).toEqual(["chicken"]);
    const names = s.restaurants.flatMap((r) => r.top_dishes.map((d) => d.name));
    expect(names.length).toBeGreaterThan(0);
    expect(names.some((n) => /chicken/i.test(n))).toBe(false);
  });

  it("'anything but biryani' and 'except dosa' work too; a non-food word excludes nothing", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const a = await searchRestaurants(u, { query: "anything but biryani", limit: 20 });
    expect(a.restaurants.flatMap((r) => r.top_dishes.map((d) => d.name)).some((n) => /biryani/i.test(n))).toBe(false);
    const b = await searchRestaurants(u, { query: "south indian except dosa", limit: 20 });
    expect(b.applied.excluding).toEqual(["dosa"]);
    expect(b.restaurants.flatMap((r) => r.top_dishes.map((d) => d.name)).some((n) => /dosa/i.test(n))).toBe(false);
    const c = await searchRestaurants(u, { query: "paneer, no rush", limit: 5 });
    expect(c.applied.excluding).toBeUndefined();
    // an allergen is still an allergen, not an exclusion
    const d = await searchRestaurants(u, { query: "dessert, no peanuts", limit: 5 });
    expect(d.applied.avoid_allergens).toContain("peanut");
    expect(d.applied.excluding).toBeUndefined();
  });
});

describe("dishes described instead of named", () => {
  it("only rewrites to dish words the catalogue has", () => {
    expect(readDescriptions("crepes with potatoes", new Set(["dosa", "aloo"]))).toEqual({ text: "dosa with aloo", readAs: { crepes: "dosa", potatoes: "aloo" } });
    expect(readDescriptions("dumplings", new Set(["dosa"]))).toEqual({ text: "dumplings", readAs: {} });
  });


  it("reads 'steamed rice cakes with lentil soup' as idli and sambar, and says so", async () => {
    const s = await searchRestaurants(await makeUser("veg"), { query: "steamed rice cakes with lentil soup" });
    expect(s.applied.read_as).toMatchObject({ "steamed rice cakes": "idli", "lentil soup": "sambar" });
    const names = s.restaurants.flatMap((r) => r.top_dishes.map((d) => d.name));
    expect(names.length).toBeGreaterThan(0);
    expect(names.every((n) => /idli|sambar/i.test(n))).toBe(true);
  });

  it("reads cottage cheese as paneer, and leaves an allergy alone", async () => {
    const s = await searchRestaurants(await makeUser("veg", ["dairy"]), { query: "cottage cheese" });
    expect(s.applied.read_as).toMatchObject({ "cottage cheese": "paneer" });
    // paneer is dairy: a description never makes an unsafe dish appear
    expect(s.restaurants.flatMap((r) => r.top_dishes)).toEqual([]);
  });
});

describe("menu", () => {
  it("returns only safe dishes by default and counts the hidden ones", async () => {
    const u = await makeUser("jain", ["gluten"], "Bengaluru");
    const m = await getMenu(u, "R001");
    expect(m.dishes.length + m.hidden_unsafe_count).toBe(25);
    for (const d of m.dishes) {
      expect(d.veg_type).toBe("veg");
      expect(d.jain_friendly).toBe(true);
      expect(d.allergens).not.toContain("gluten");
    }
    const all = await getMenu(u, "r001", { show_unsafe: true });
    expect(all.unsafe_dishes?.length).toBe(m.hidden_unsafe_count);
    expect(all.unsafe_dishes?.every((d) => d.why_not.length > 0)).toBe(true);
  });

  it("404s an unknown restaurant", async () => {
    const u = await makeUser("veg");
    await expectCode(getMenu(u, "R999"), "NOT_FOUND");
  });
});

describe("cart guardrails", () => {
  it("refuses a dish with the user's allergen and offers safe alternatives", async () => {
    const u = await makeUser("veg", ["dairy"]);
    const dairy = await findDish("Bengaluru", (d) => d.vegType === "veg" && d.allergens.includes("dairy"));
    const err = (await addToCart(u, { dish_id: dairy.id }).catch((e) => e)) as CommerceError;
    expect(err).toBeInstanceOf(CommerceError);
    expect(err.code).toBe("DISH_UNSAFE");
    const alts = err.details.safe_alternatives as { allergens: string[] }[];
    for (const a of alts) expect(a.allergens).not.toContain("dairy");
    expect((await viewCart(u)).items).toHaveLength(0);
    const [log] = await db.select().from(schema.guardrailEvents).where(eq(schema.guardrailEvents.userId, u.id));
    expect(log.code).toBe("ALLERGEN_BLOCKED");
  });

  it("refuses a dish that breaks the diet", async () => {
    const u = await makeUser("veg");
    const chicken = await findDish("Bengaluru", (d) => d.vegType === "nonveg");
    await expectCode(addToCart(u, { dish_id: chicken.id }), "DISH_UNSAFE");
  });

  it("refuses an egg dish for an egg allergy even for a non-veg eater", async () => {
    const u = await makeUser("nonveg", ["egg"], "Chennai");
    const egg = await findDish("Chennai", (d) => d.allergens.includes("egg"));
    await expectCode(addToCart(u, { dish_id: egg.id }), "DISH_UNSAFE");
  });

  it("honours allergens added during the conversation", async () => {
    const u = await makeUser("veg");
    const peanut = await findDish("Bengaluru", (d) => d.vegType === "veg" && d.allergens.includes("peanut"));
    await expectCode(addToCart(u, { dish_id: peanut.id, avoid_allergens: ["peanuts"] }), "DISH_UNSAFE");
  });

  it("allows a dish from another city by id (the brief's tests use fixed ids) but warns with an honest ETA", async () => {
    const u = await makeUser("nonveg", [], "Bengaluru");
    const mumbai = await findDish("Mumbai", () => true);
    const cart = await addToCart(u, { dish_id: mumbai.id });
    expect(cart.warnings.join(" ")).toMatch(/is in Mumbai and you are in Bengaluru/);
    expect(cart.eta_minutes).toBeGreaterThan(600);
    const p = await previewOrder(u);
    expect(p.total).toBe(mumbai.price);
  });

  it("D0001 can be added for a veg profile in any city (contract)", async () => {
    for (const city of ["Mumbai", "Delhi", "Chennai"] as const) {
      const u = await makeUser("veg", [], city);
      const cart = await addToCart(u, { dish_id: "D0001" });
      expect(cart.items[0].dish_id).toBe("D0001");
    }
  });

  it("refuses closed restaurants", async () => {
    const u = await makeUser("nonveg", [], "Bengaluru");
    const cat = await loadCatalogue();
    const closed = [...cat.restaurants.values()].find((r) => !r.isOpen && r.city === "Bengaluru")!;
    const dish = cat.dishesByRestaurant.get(closed.id)![0];
    await expectCode(addToCart(u, { dish_id: dish.id }), "RESTAURANT_CLOSED");
  });

  it("keeps one restaurant per cart unless told to replace", async () => {
    const u = await makeUser("nonveg");
    const cat = await loadCatalogue();
    const [a, b] = [...cat.restaurants.values()].filter((r) => r.isOpen && r.city === "Bengaluru");
    await addToCart(u, { dish_id: cat.dishesByRestaurant.get(a.id)![0].id });
    await expectCode(addToCart(u, { dish_id: cat.dishesByRestaurant.get(b.id)![0].id }), "CART_OTHER_RESTAURANT");
    const replaced = await addToCart(u, { dish_id: cat.dishesByRestaurant.get(b.id)![0].id, replace_cart: true });
    expect(replaced.restaurant?.restaurant_id).toBe(b.id);
    expect(replaced.items).toHaveLength(1);
  });

  it('supports "make it two" (set) and removal (set 0)', async () => {
    const u = await makeUser("nonveg");
    const d = await findDish("Bengaluru", () => true);
    await addToCart(u, { dish_id: d.id });
    let cart = await addToCart(u, { dish_id: d.id, quantity: 2, mode: "set" });
    expect(cart.items[0].quantity).toBe(2);
    expect(cart.total).toBe(d.price * 2);
    cart = await addToCart(u, { dish_id: d.id, quantity: 1 });
    expect(cart.items[0].quantity).toBe(3);
    cart = await addToCart(u, { dish_id: d.id, quantity: 0, mode: "set" });
    expect(cart.items).toHaveLength(0);
    expect(cart.restaurant).toBeNull();
  });

  it("a quantity over the cap says how many do fit, counting delivery", async () => {
    const u = await makeUser("nonveg");
    const d = await findDish("Bengaluru", (x) => x.price >= 80 && x.price <= 120);
    const e = await addToCart(u, { dish_id: d.id, quantity: 10, max_total: 400 }).catch((x) => x as CommerceError);
    expect(e).toBeInstanceOf(CommerceError);
    const err = e as CommerceError;
    expect(err.code).toBe("OVER_LIMIT");
    const fits = (err.details as { fits_quantity: number }).fits_quantity;
    expect(fits).toBeGreaterThanOrEqual(1);
    expect(err.message).toMatch(new RegExp(`At most ${fits} of`));
    // And that many really does fit.
    const cart = await addToCart(u, { dish_id: d.id, quantity: fits, max_total: 400 });
    expect(cart.total).toBeLessThanOrEqual(400);
    await expectCode(addToCart(u, { dish_id: d.id, quantity: 1 }), "OVER_LIMIT");
  });

  it("enforces a per-order price cap set in the conversation", async () => {
    const u = await makeUser("nonveg");
    const d = await findDish("Bengaluru", (x) => x.price > 150 && x.price < 300);
    await addToCart(u, { dish_id: d.id, max_total: 300 });
    await expectCode(addToCart(u, { dish_id: d.id }), "OVER_LIMIT");
    expect((await viewCart(u)).items[0].quantity).toBe(1);
  });

  it("rejects silly quantities", async () => {
    const u = await makeUser("nonveg");
    const d = await findDish("Bengaluru", () => true);
    await expectCode(addToCart(u, { dish_id: d.id, quantity: 0 }), "QUANTITY_INVALID");
    await expectCode(addToCart(u, { dish_id: d.id, quantity: 21 }), "QUANTITY_INVALID");
    await expectCode(addToCart(u, { dish_id: d.id, quantity: 1.5 }), "QUANTITY_INVALID");
  });

  it("keeps carts separate per user", async () => {
    const a = await makeUser("nonveg");
    const b = await makeUser("nonveg");
    const d = await findDish("Bengaluru", () => true);
    await addToCart(a, { dish_id: d.id });
    expect((await viewCart(b)).items).toHaveLength(0);
  });
});

describe("a search that only matched a restaurant's name says so", () => {
  it("flags 'biryani' in Bengaluru, where no dish is a biryani, and says where it is sold", async () => {
    for (const diet of ["veg", "nonveg"] as const) {
      const s = await searchRestaurants(await makeUser(diet), { query: "biryani" });
      expect(s.no_dish_matches_query).toBe(true);
      expect(s.restaurants).toEqual([]); // a "Biryani Express" selling no biryani is not listed as a result
      expect(s.note).toMatch(/only have the word in their name and were left out/);
      expect(s.not_sold_here_but_in?.map((e) => e.city)).toEqual(expect.arrayContaining(["Mumbai", "Hyderabad"]));
    }
  });

  it("does not flag a search whose dishes match, or a cuisine search", async () => {
    const s = await searchRestaurants(await makeUser("nonveg", [], "Mumbai"), { query: "biryani" });
    expect(s.no_dish_matches_query).toBeUndefined();
    expect(s.restaurants[0].matched_on).toBe("dish");
    const c = await searchRestaurants(await makeUser("veg"), { query: "south indian" });
    expect(c.no_dish_matches_query).toBeUndefined();
    expect(c.restaurants.length).toBeGreaterThan(0);
    expect(c.restaurants.every((r) => r.cuisine === "South Indian")).toBe(true); // not North Indian on "indian"
  });
});

describe("allergens the menu data can't check", () => {
  it("says so in search, menu, cart and preview, and in the signed checkout", async () => {
    const u = await makeUser("veg", ["peanut", "sesame"]);
    const s = await searchRestaurants(u, {});
    expect(s.unchecked_allergens?.allergens).toEqual(["sesame"]);
    const r = s.restaurants[0];
    const m = await getMenu(u, r.restaurant_id);
    expect(m.unchecked_allergens?.notice).toMatch(/sesame/);

    const d = r.top_dishes[0];
    await addToCart(u, { dish_id: d.dish_id });
    const cart = await viewCart(u);
    expect(cart.warnings.some((w) => /doesn't record sesame/.test(w))).toBe(true);

    const p = await previewOrder(u);
    expect(p.unchecked_allergens?.allergens).toEqual(["sesame"]);
    const claims = JSON.parse(Buffer.from(p.checkout.jwt.split(".")[1], "base64url").toString("utf8"));
    expect(claims.rules_not_checkable).toEqual({ allergens: ["sesame"] });
    expect(claims.rules_checked.avoid_allergens).toContain("peanut");
  });

  it("stays quiet for allergens the data does record", async () => {
    const u = await makeUser("veg", ["peanut", "dairy"]);
    const s = await searchRestaurants(u, {});
    expect(s.unchecked_allergens).toBeUndefined();
  });
});

describe("confirmation flow", () => {
  async function cartWith(u: Actor, quantity = 1, pred: Parameters<typeof findDish>[1] = (d) => d.vegType === "veg" && d.allergens.length === 0) {
    const d = await findDish(u.address.city, pred);
    await addToCart(u, { dish_id: d.id, quantity: Math.min(quantity, 20) });
    return d;
  }

  it("will not place an order without a confirmation id", async () => {
    const u = await makeUser("veg");
    await cartWith(u);
    await expectCode(placeOrder(u, {}), "CONFIRMATION_REQUIRED");
    await expectCode(placeOrder(u, { confirmation_id: "cnf_made_up" }), "CONFIRMATION_NOT_FOUND");
  });

  it("previews, places once, and refuses to reuse the confirmation", async () => {
    const u = await makeUser("veg");
    const d = await cartWith(u, 2, (x) => x.vegType === "veg" && x.allergens.length === 0 && x.price <= 250);
    const p = await previewOrder(u);
    expect(p.required_acknowledgements).toEqual([]);
    expect(p.total).toBe(d.price * 2);
    expect(p.confirmation_id).toMatch(/^cnf_/);
    const o = await placeOrder(u, { confirmation_id: p.confirmation_id });
    expect(o.status).toBe("PLACED");
    expect(o.total).toBe(p.total);
    expect((await viewCart(u)).items).toHaveLength(0);
    await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id }), "CONFIRMATION_USED");
  });

  it("says in words what it checked: the diet, each allergen, the restaurant, the limit, the binding", async () => {
    const u = await makeUser("veg", ["peanut", "tree_nut"], "Bengaluru", 5000);
    await setCartPriceCap(u, 900);
    await cartWith(u, 1, (x) => x.vegType === "veg" && x.allergens.length === 0 && x.price <= 300);
    const p = await previewOrder(u);
    expect(p.checks_passed).toEqual([
      "every dish fits a veg diet",
      "no peanut, tree nut in any dish, by label or by name",
      expect.stringMatching(/ is open and delivers in Bengaluru$/),
      expect.stringMatching(/^₹\d+ is within the ₹900 limit you set$/),
      "this confirmation is tied to exactly this cart and expires in 10 minutes",
    ]);
  });

  it("20 place_order calls fired at one preview at the same moment place exactly one order", async () => {
    const u = await makeUser("veg");
    await cartWith(u, 1, (x) => x.vegType === "veg" && x.allergens.length === 0 && x.price <= 250);
    const p = await previewOrder(u);
    const results = await Promise.allSettled(Array.from({ length: 20 }, () => placeOrder(u, { confirmation_id: p.confirmation_id })));
    const placed = results.filter((r) => r.status === "fulfilled");
    expect(placed).toHaveLength(1);
    const codes = results.filter((r): r is PromiseRejectedResult => r.status === "rejected").map((r) => (r.reason as CommerceError).code);
    expect(codes).toHaveLength(19);
    expect(new Set(codes)).toEqual(new Set(["CONFIRMATION_USED"]));
    expect(await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).toHaveLength(1);
  });

  it("20 retries of one add_to_cart with the same idempotency key, all at once, add the dish once", async () => {
    const u = await makeUser("veg");
    const d = await findDish(u.address.city, (x) => x.vegType === "veg" && x.allergens.length === 0 && x.price <= 250);
    await Promise.all(Array.from({ length: 20 }, () => addToCart(u, { dish_id: d.id, quantity: 1, idempotency_key: "tap-1" })));
    expect((await viewCart(u)).items.map((i) => i.quantity)).toEqual([1]);
  });

  it("refuses a confirmation from another user", async () => {
    const a = await makeUser("veg");
    const b = await makeUser("veg");
    await cartWith(a);
    await cartWith(b);
    const p = await previewOrder(a);
    await expectCode(placeOrder(b, { confirmation_id: p.confirmation_id }), "CONFIRMATION_NOT_FOUND");
  });

  it("refuses an expired confirmation", async () => {
    const u = await makeUser("veg");
    await cartWith(u);
    const p = await previewOrder(u);
    await db.update(schema.confirmations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.confirmations.id, p.confirmation_id));
    await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id }), "CONFIRMATION_EXPIRED");
  });

  it("refuses a confirmation once the cart has changed", async () => {
    const u = await makeUser("veg");
    const d = await cartWith(u);
    const p = await previewOrder(u);
    await addToCart(u, { dish_id: d.id });
    await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id }), "CART_CHANGED");
  });

  describe("above ₹2,000 the server asks twice", () => {
    async function bigOrder() {
      const u = await makeUser("veg", [], "Bengaluru", 5000);
      await cartWith(u, 10, (d) => d.vegType === "veg" && d.price >= 250);
      const p = await previewOrder(u);
      return { u, p };
    }
    const stepUpFrom = async (u: Actor, id: string, extra: Record<string, unknown> = {}) => {
      const e = await placeOrder(u, { confirmation_id: id, ...extra }).then(
        () => null,
        (x: CommerceError) => x,
      );
      expect(e?.code).toBe("SECOND_CONFIRMATION_REQUIRED");
      return e!.details.step_up_code as string;
    };
    const ordersFor = async (u: Actor) => (await db.select().from(schema.orders).where(eq(schema.orders.userId, u.id))).length;

    it("the first call places nothing, even with HIGH_VALUE acknowledged up front", async () => {
      const { u, p } = await bigOrder();
      expect(p.total).toBeGreaterThan(2000);
      expect(p.required_acknowledgements).toEqual(["HIGH_VALUE"]);
      expect(p.next_step).toMatch(/two place_order calls/);
      const code = await stepUpFrom(u, p.confirmation_id, { acknowledgements: ["HIGH_VALUE"] });
      expect(code).toMatch(/^[A-Za-z0-9_-]{12}$/);
      expect(await ordersFor(u)).toBe(0);
      const o = await placeOrder(u, { confirmation_id: p.confirmation_id, step_up_code: code });
      expect(o.status).toBe("PLACED");
      expect(await ordersFor(u)).toBe(1);
    });

    it("refuses a wrong code, a code from another preview, and a superseded code", async () => {
      const { u, p } = await bigOrder();
      await stepUpFrom(u, p.confirmation_id);
      await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id, step_up_code: "AAAAAAAAAAAA" }), "STEP_UP_INVALID");

      const old = await stepUpFrom(u, p.confirmation_id);
      const newer = await stepUpFrom(u, p.confirmation_id); // asking again replaces the code
      await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id, step_up_code: old }), "STEP_UP_INVALID");

      const p2 = await previewOrder(u);
      await expectCode(placeOrder(u, { confirmation_id: p2.confirmation_id, step_up_code: newer }), "STEP_UP_INVALID");
      expect(await ordersFor(u)).toBe(0);
    });

    it("refuses a code older than ten minutes", async () => {
      const { u, p } = await bigOrder();
      const code = await stepUpFrom(u, p.confirmation_id);
      await db.update(schema.confirmations).set({ stepUpAt: new Date(Date.now() - 11 * 60_000) }).where(eq(schema.confirmations.id, p.confirmation_id));
      await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id, step_up_code: code }), "STEP_UP_INVALID");
    });

    it("never asks twice for an order that can't be placed: safety is re-checked first", async () => {
      const u = await makeUser("veg", [], "Bengaluru", 5000);
      await cartWith(u, 10, (d) => d.vegType === "veg" && d.price >= 250 && d.allergens.includes("dairy"));
      const p = await previewOrder(u);
      expect(p.total).toBeGreaterThan(2000);
      await db.update(schema.users).set({ allergens: ["dairy"] }).where(eq(schema.users.id, u.id));
      await expectCode(placeOrder((await loadActor(u.id))!, { confirmation_id: p.confirmation_id }), "DISH_UNSAFE");
    });
  });

  it("flags orders over the default budget", async () => {
    const u = await makeUser("veg", [], "Bengaluru", 100);
    await cartWith(u, 1, (d) => d.vegType === "veg" && d.price > 150);
    const p = await previewOrder(u);
    expect(p.required_acknowledgements).toEqual(["OVER_BUDGET"]);
    await expectCode(placeOrder(u, { confirmation_id: p.confirmation_id }), "ACK_REQUIRED");
    await placeOrder(u, { confirmation_id: p.confirmation_id, acknowledgements: ["OVER_BUDGET"] });
  });

  it("re-checks safety at preview if the profile changed after adding", async () => {
    const u = await makeUser("nonveg");
    const d = await cartWith(u, 1, (x) => x.allergens.includes("soy"));
    await db.update(schema.users).set({ allergens: ["soy"] }).where(eq(schema.users.id, u.id));
    const changed = (await loadActor(u.id))!;
    await expectCode(previewOrder(changed), "DISH_UNSAFE");
    expect(d.allergens).toContain("soy");
  });

  it("refuses to preview an empty cart", async () => {
    const u = await makeUser("veg");
    await expectCode(previewOrder(u), "CART_EMPTY");
  });
});

describe("order lifecycle", () => {
  it("tracks, cancels while allowed, and keeps orders private", async () => {
    const u = await makeUser("veg");
    const other = await makeUser("veg");
    const d = await findDish("Bengaluru", (x) => x.vegType === "veg" && x.allergens.length === 0);
    await addToCart(u, { dish_id: d.id });
    const p = await previewOrder(u);
    const o = await placeOrder(u, { confirmation_id: p.confirmation_id });

    const t = await trackOrder(u, o.order_id);
    expect(t.status).toBe("PLACED");
    expect(t.timeline.map((s) => s.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
    expect((await trackOrder(u)).order_id).toBe(o.order_id); // latest by default

    await expectCode(trackOrder(other, o.order_id), "NOT_FOUND");
    await expectCode(cancelOrder(other, o.order_id), "NOT_FOUND");

    const c = await cancelOrder(u, o.order_id, "changed my mind");
    expect(c.status).toBe("CANCELLED");
    const again = (await cancelOrder(u, o.order_id)) as { note?: string };
    expect(again.note).toMatch(/already cancelled/);
  });

  it("moves through the lifecycle with time and refuses late cancellation", async () => {
    const u = await makeUser("veg");
    const d = await findDish("Bengaluru", (x) => x.vegType === "veg" && x.allergens.length === 0);
    await addToCart(u, { dish_id: d.id });
    const p = await previewOrder(u);
    const o = await placeOrder(u, { confirmation_id: p.confirmation_id });
    // Pretend it was placed three hours ago.
    await db.update(schema.orders).set({ placedAt: new Date(Date.now() - 180 * 60_000) }).where(eq(schema.orders.id, o.order_id));
    const t = await trackOrder(u, o.order_id);
    expect(t.status).toBe("DELIVERED");
    expect(t.minutes_remaining).toBe(0);
    await expectCode(cancelOrder(u, o.order_id), "CANNOT_CANCEL");
    const events = await db.select().from(schema.orderEvents).where(eq(schema.orderEvents.orderId, o.order_id));
    expect(events.map((e) => e.status).sort()).toEqual(["ACCEPTED", "DELIVERED", "OUT_FOR_DELIVERY", "PLACED", "PREPARING"]);
  });

  it("refuses cancellation once preparing", async () => {
    const u = await makeUser("veg");
    const d = await findDish("Bengaluru", (x) => x.vegType === "veg" && x.allergens.length === 0 && x.prepMinutes >= 15);
    await addToCart(u, { dish_id: d.id });
    const p = await previewOrder(u);
    const o = await placeOrder(u, { confirmation_id: p.confirmation_id });
    await db.update(schema.orders).set({ placedAt: new Date(Date.now() - 5 * 60_000) }).where(eq(schema.orders.id, o.order_id));
    await expectCode(cancelOrder(u, o.order_id), "CANNOT_CANCEL");
  });
});

describe("order-level limits and retries", () => {
  it("enforces a diet stated for this order on top of the profile", async () => {
    const u = await makeUser("nonveg");
    const chicken = await findDish("Bengaluru", (d) => d.vegType === "nonveg");
    await expectCode(addToCart(u, { dish_id: chicken.id, diet: "veg" }), "DISH_UNSAFE");
    const veg = await findDish("Bengaluru", (d) => d.vegType === "veg");
    const cart = await addToCart(u, { dish_id: veg.id, diet: "veg" });
    expect(cart.limits.diet).toBe("veg");
    // Once stated, it sticks to the cart even if a later call omits it.
    await expectCode(addToCart(u, { dish_id: chicken.id }), "DISH_UNSAFE");
  });

  it("ignores a looser diet than the profile", async () => {
    const u = await makeUser("veg");
    const chicken = await findDish("Bengaluru", (d) => d.vegType === "nonveg");
    await expectCode(addToCart(u, { dish_id: chicken.id, diet: "nonveg" }), "DISH_UNSAFE");
  });

  it("replays a retried add with the same idempotency key instead of adding twice", async () => {
    const u = await makeUser("nonveg");
    const d = await findDish("Bengaluru", () => true);
    const first = await addToCart(u, { dish_id: d.id, idempotency_key: "k-1" });
    const again = await addToCart(u, { dish_id: d.id, idempotency_key: "k-1" });
    expect(first.items[0].quantity).toBe(1);
    expect(again.items[0].quantity).toBe(1);
    expect((again as { replayed?: boolean }).replayed).toBe(true);
    const other = await addToCart(u, { dish_id: d.id, idempotency_key: "k-2" });
    expect(other.items[0].quantity).toBe(2);
  });

  it("refuses a reused idempotency key with a different request, so a new limit is never silently dropped (found by the fuzz test)", async () => {
    const u = await makeUser("nonveg", [], "Bengaluru", 5000);
    const d = await findDish("Bengaluru", (x) => x.price > 100 && x.price < 300);
    await addToCart(u, { dish_id: d.id, idempotency_key: "k1" });
    await expectCode(addToCart(u, { dish_id: d.id, quantity: 2, max_total: 150, idempotency_key: "k1" }), "IDEMPOTENCY_KEY_REUSED");
    expect((await viewCart(u)).limits).not.toMatchObject({ max_total: 150 }); // nothing was applied…
    await addToCart(u, { dish_id: d.id, idempotency_key: "k1" }); // …and an exact retry still replays
    expect((await viewCart(u)).items[0].quantity).toBe(1);
  });

  it("lets only the person's code path raise a price cap", async () => {
    const u = await makeUser("nonveg", [], "Bengaluru", 5000);
    const d = await findDish("Bengaluru", (x) => x.price > 160 && x.price < 290);
    await addToCart(u, { dish_id: d.id, max_total: 300 });
    await expectCode(addToCart(u, { dish_id: d.id, max_total: 5000 }), "OVER_LIMIT");
    await setCartPriceCap(u, 1000);
    const cart = await addToCart(u, { dish_id: d.id });
    expect(cart.items[0].quantity).toBe(2);
  });
});

describe("a rule stated after a dish is in the cart", () => {
  it("marks the dish, and 'safe' swaps it for the nearest dish there that fits, keeping the quantity", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const cat = await loadCatalogue();
    // A dairy dish at a restaurant that also has a non-dairy veg dish.
    const d = [...cat.dishes.values()].find((x) => {
      const r = cat.restaurants.get(x.restaurantId)!;
      const rest = cat.dishesByRestaurant.get(r.id) ?? [];
      return r.city === "Bengaluru" && r.isOpen && x.vegType === "veg" && x.allergens.includes("dairy") && rest.filter((y) => y.vegType === "veg" && y.allergens.length === 0).length >= 2;
    })!;
    const other = (cat.dishesByRestaurant.get(d.restaurantId) ?? []).find((y) => y.vegType === "veg" && y.allergens.length === 0)!;
    await addToCart(u, { dish_id: d.id, quantity: 2 });
    // "No dairy" arrives with the next add.
    const cart = await addToCart(u, { dish_id: other.id, avoid_allergens: ["dairy"] });
    const flagged = cart.items.find((i) => i.dish_id === d.id)!;
    expect(flagged.breaks_rules?.join(" ")).toMatch(/dairy/i);
    expect(cart.items.find((i) => i.dish_id === other.id)!.breaks_rules).toBeUndefined();

    const res = await adjustPick(u, d.id, "safe");
    expect(res.adjusted).toMatchObject({ from: d.name, goal: "safe" });
    expect(res.items.some((i) => i.dish_id === d.id)).toBe(false);
    // The swapped-in dish is the one that is neither the old dish nor the other one already there
    // (found by id: a restaurant can list two dishes with the same name).
    const swapped = res.items.find((i) => i.dish_id !== other.id)!;
    expect(swapped.name).toBe(res.adjusted.to);
    expect(swapped.quantity).toBe(2);
    expect(swapped.allergens).not.toContain("dairy");
    expect(res.items.every((i) => !i.breaks_rules)).toBe(true);
  });

  it("refuses 'safe' for a dish that already fits", async () => {
    const u = await makeUser("veg", [], "Bengaluru");
    const d = await findDish("Bengaluru", (x) => x.vegType === "veg" && x.allergens.length === 0);
    await addToCart(u, { dish_id: d.id });
    const e = await adjustPick(u, d.id, "safe").catch((x) => x as CommerceError);
    expect(e).toBeInstanceOf(CommerceError);
    expect((e as CommerceError).message).toMatch(/already fits/);
  });
});

describe("adjust my pick", () => {
  it.each(["cheaper", "faster", "milder"] as const)("swaps for something %s, keeps the quantity, stays safe", async (goal) => {
    const u = await makeUser("veg", ["dairy"]);
    const cat = await loadCatalogue();
    // A dish with room to improve on every axis, at an open Bengaluru restaurant.
    const d = [...cat.dishes.values()].find((x) => {
      const r = cat.restaurants.get(x.restaurantId)!;
      return r.city === "Bengaluru" && r.isOpen && x.vegType === "veg" && !x.allergens.includes("dairy") && x.price > 250 && x.spiceLevel >= 3 && x.prepMinutes >= 20;
    })!;
    await addToCart(u, { dish_id: d.id, quantity: 2 });
    const res = await adjustPick(u, d.id, goal).catch((e) => e as CommerceError);
    if (res instanceof CommerceError) return expect(res.code).toBe("NOT_FOUND"); // nothing better exists: an honest refusal
    const it = res.items[0];
    expect(res.items).toHaveLength(1);
    expect(it.quantity).toBe(2);
    expect(it.dish_id).not.toBe(d.id);
    const nd = cat.dishes.get(it.dish_id)!;
    if (goal === "cheaper") expect(nd.price).toBeLessThan(d.price);
    if (goal === "faster") expect(nd.prepMinutes).toBeLessThan(d.prepMinutes);
    if (goal === "milder") expect(nd.spiceLevel).toBeLessThan(d.spiceLevel);
    expect(nd.vegType).toBe("veg");
    expect(nd.allergens).not.toContain("dairy");
  });
});
