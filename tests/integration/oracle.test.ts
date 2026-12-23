import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { checkDish, checkPerson, checkRestaurant, Ledger, RAW_DISHES, RAW_RESTAURANTS, safeFor, travel } from "../../evals/oracle";

afterAll(async () => {
  await pool.end();
});

const home = { lat: 12.9352, lng: 77.6245 };
const raw = RAW_DISHES.find((d) => d.veg_type === "veg" && d.allergens.length === 0 && !/paneer|naan|puri/i.test(d.name))!;
const rest = RAW_RESTAURANTS.find((r) => r.id === raw.restaurant_id)!;
const asShown = () => ({ dish_id: raw.id, name: raw.name, price: raw.price, veg_type: raw.veg_type, jain_friendly: raw.jain_friendly, spice_level: raw.spice_level, allergens: raw.allergens, rating: raw.rating, prep_minutes: raw.prep_minutes, eta_minutes: raw.prep_minutes + travel(rest, home).minutes });

describe("the oracle catches wrong tool answers", () => {
  it("passes a faithful dish and flags a wrong price, a wrong ETA and an unsafe dish", () => {
    const ok = new Ledger();
    checkDish(ok, "t", asShown(), rest.id, home, "veg", []);
    expect(ok.mismatches).toEqual([]);

    for (const [change, field] of [
      [{ price: raw.price - 1 }, "price"],
      [{ eta_minutes: asShown().eta_minutes - 5 }, "eta_minutes"],
    ] as const) {
      const L = new Ledger();
      checkDish(L, "t", { ...asShown(), ...change }, rest.id, home, "veg", []);
      expect(L.mismatches.map((m) => m.field).join()).toContain(field);
    }
    const meat = RAW_DISHES.find((d) => d.veg_type === "nonveg")!;
    const L = new Ledger();
    checkDish(L, "t", { ...asShown(), dish_id: meat.id, name: meat.name, price: meat.price, veg_type: meat.veg_type, jain_friendly: meat.jain_friendly, spice_level: meat.spice_level, allergens: meat.allergens, rating: meat.rating, prep_minutes: meat.prep_minutes }, meat.restaurant_id, home, "veg", []);
    expect(L.mismatches.some((m) => m.field.includes("is safe for veg"))).toBe(true);
  });

  it("reads names as well as labels, and flags a restaurant that misreports itself", () => {
    expect(safeFor("veg", [], { ...raw, name: "Chicken Tikka" }).ok).toBe(false);
    expect(safeFor("jain", [], { ...raw, jain_friendly: true, name: "Aloo Paratha" }).ok).toBe(false);
    expect(safeFor("veg", ["peanut"], { ...raw, name: "Peanut Chikki" }).ok).toBe(false);
    const t = travel(rest, home);
    const L = new Ledger();
    checkRestaurant(L, "t", { restaurant_id: rest.id, name: rest.name, cuisine: rest.cuisine, city: rest.city, rating: rest.rating, price_band: rest.price_band, is_open: !rest.is_open, open_hours: rest.open_hours, distance_km: Math.round(t.km * 10) / 10, travel_minutes: t.minutes }, home);
    expect(L.mismatches.map((m) => m.field)).toEqual([`${rest.id}.is_open`]);
  });

  it("finds every live answer for two people faithful to the dataset", async () => {
    for (const p of [
      { diet: "jain" as const, allergens: ["peanut"], city: "Mumbai", budget: 500 },
      { diet: "eggetarian" as const, allergens: ["dairy", "gluten"], city: "Chennai", budget: 300 },
    ]) {
      const L = new Ledger(p.city);
      await checkPerson(p, L);
      expect(L.mismatches).toEqual([]);
      expect(L.answers).toBeGreaterThan(40);
      expect(L.checks).toBeGreaterThan(1000);
    }
  }, 120_000);
});
