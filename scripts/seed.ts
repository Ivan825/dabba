/**
 * Seed the catalogue from the official dataset (ids kept exactly) and create demo users.
 * Idempotent: safe to run on every deploy.
 *
 *   pnpm db:seed
 */
import { readFileSync } from "node:fs";
import { assertDataset } from "../src/lib/dataset";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { cleanupThrowaways } from "../src/lib/cleanup";
import { defaultAddress, type City } from "../src/lib/geo";
import { dishViolations, sanitiseUntrustedText, type Diet } from "../src/lib/safety";

type RawRestaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};
type RawDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

const dataDir = join(process.cwd(), "data");
assertDataset(dataDir); // refuse to seed from an edited copy of the challenge data
const read = <T,>(f: string): T => JSON.parse(readFileSync(join(dataDir, f), "utf8")) as T;

/** Test logins listed in the README. Passwords are for the demo only. */
export const DEMO_USERS: {
  email: string;
  name: string;
  diet: Diet;
  allergens: string[];
  budget: number;
  city: City;
  locality: string;
}[] = [
  { email: "asha@twiggy.test", name: "Asha (veg, peanut allergy)", diet: "veg", allergens: ["peanut"], budget: 500, city: "Bengaluru", locality: "Koramangala" },
  { email: "rohan@twiggy.test", name: "Rohan (non-veg, shellfish allergy)", diet: "nonveg", allergens: ["shellfish"], budget: 800, city: "Mumbai", locality: "Bandra West" },
  { email: "meera@twiggy.test", name: "Meera (Jain, gluten-free)", diet: "jain", allergens: ["gluten"], budget: 400, city: "Delhi", locality: "Hauz Khas" },
  { email: "kabir@twiggy.test", name: "Kabir (eggetarian, no restrictions)", diet: "eggetarian", allergens: [], budget: 600, city: "Pune", locality: "Koregaon Park" },
];
export const DEMO_PASSWORD = "twiggy-demo-2026";

/**
 * Demo staff, partner and rider logins for the other dabba apps. They are sandboxed
 * (src/lib/sandbox.ts): they see and act only on demo, guest and eval accounts, never real sign-ups.
 */
export const ROLE_USERS: { email: string; name: string; role: "staff" | "partner" | "rider" }[] = [
  { email: "ops@twiggy.test", name: "Ops (demo support)", role: "staff" },
  { email: "partner@twiggy.test", name: "Partner (demo kitchen)", role: "partner" },
  { email: "rider@twiggy.test", name: "Rider (demo, Bengaluru)", role: "rider" },
];

async function main() {
  const restaurants = read<RawRestaurant[]>("restaurants.json");
  const dishes = read<RawDish[]>("dishes.json");

  let flagged = 0;
  const restaurantRows = restaurants.map((r) => {
    const clean = sanitiseUntrustedText(r.description);
    if (clean.flagged) flagged++;
    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      descriptionRaw: r.description,
      description: clean.text,
      descriptionFlagged: clean.flagged,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };
  });

  await db
    .insert(schema.restaurants)
    .values(restaurantRows)
    .onConflictDoUpdate({
      target: schema.restaurants.id,
      set: {
        name: sql`excluded.name`,
        city: sql`excluded.city`,
        cuisine: sql`excluded.cuisine`,
        descriptionRaw: sql`excluded.description_raw`,
        description: sql`excluded.description`,
        descriptionFlagged: sql`excluded.description_flagged`,
        lat: sql`excluded.lat`,
        lng: sql`excluded.lng`,
        rating: sql`excluded.rating`,
        openHours: sql`excluded.open_hours`,
        isOpen: sql`excluded.is_open`,
        priceBand: sql`excluded.price_band`,
      },
    });

  const dishRows = dishes.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: d.name,
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));
  for (let i = 0; i < dishRows.length; i += 500) {
    await db
      .insert(schema.dishes)
      .values(dishRows.slice(i, i + 500))
      .onConflictDoUpdate({
        target: schema.dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  for (const u of DEMO_USERS) {
    await db
      .insert(schema.users)
      .values({
        email: u.email,
        name: u.name,
        passwordHash,
        diet: u.diet,
        allergens: u.allergens,
        defaultBudget: u.budget,
        address: defaultAddress(u.city, u.locality),
      })
      .onConflictDoNothing();
  }

  // The demo partner runs the first open Bengaluru restaurant, near Asha, so the whole loop can be tried.
  const partnerOf = restaurantRows.filter((r) => r.city === "Bengaluru" && r.isOpen).map((r) => r.id).sort()[0];
  for (const s of ROLE_USERS) {
    const restaurant = s.role === "partner" ? partnerOf : null;
    await db
      .insert(schema.users)
      .values({ email: s.email, name: s.name, passwordHash, diet: "nonveg", allergens: [], allergiesConfirmed: true, defaultBudget: 500, address: defaultAddress("Bengaluru", "Koramangala"), role: s.role, partnerRestaurantId: restaurant })
      .onConflictDoUpdate({ target: schema.users.email, set: { role: s.role, partnerRestaurantId: restaurant } });
  }

  await seedDemoHistory(dishRows, restaurantRows);
  // Asha orders for her household too: her mother is Jain and gluten-free, her brother eats anything.
  await db
    .update(schema.users)
    .set({ household: [{ name: "Mom", diet: "jain", allergens: ["gluten"] }, { name: "Dev", diet: "nonveg", allergens: [] }] })
    .where(sql`${schema.users.email} = 'asha@twiggy.test' and ${schema.users.household} = '[]'::jsonb`);

  const cleaned = await cleanupThrowaways();
  console.log(
    `Removed ${cleaned.users_removed} throwaway users older than 3 days. Seeded ${restaurantRows.length} restaurants (${flagged} descriptions had instruction-like text removed), ${dishRows.length} dishes, ${DEMO_USERS.length} demo users.`,
  );
}

/**
 * Give each demo account a few delivered orders from the past fortnight, so memory features
 * ("your usual", learned spice comfort) show up on first sign-in. Only dishes that fit the
 * account's own rules, from open restaurants in its city. Runs once per account.
 */
async function seedDemoHistory(
  dishRows: { id: string; restaurantId: string; name: string; vegType: "veg" | "egg" | "nonveg"; jainFriendly: boolean; allergens: string[]; price: number; prepMinutes: number; spiceLevel: number }[],
  restaurantRows: { id: string; city: string; isOpen: boolean }[],
) {
  for (const u of DEMO_USERS) {
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, u.email));
    if (!user) continue;
    const [existing] = await db.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.userId, user.id)).limit(1);
    if (existing) continue;
    const open = new Set(restaurantRows.filter((r) => r.city === u.city && r.isOpen).map((r) => r.id));
    const safe = dishRows.filter((d) => open.has(d.restaurantId) && dishViolations(d, { diet: u.diet, allergens: u.allergens }).length === 0 && d.price <= u.budget);
    if (safe.length === 0) continue;
    const favourite = safe.sort((a, b) => a.price - b.price)[Math.min(3, safe.length - 1)];
    const other = safe.find((d) => d.restaurantId !== favourite.restaurantId) ?? favourite;
    const plan = [favourite, other, favourite];
    for (const [i, d] of plan.entries()) {
      const placedAt = new Date(Date.now() - (12 - i * 4) * 86_400_000);
      const cid = `cnf_demo_${user.id.slice(0, 8)}_${i}`;
      const oid = `ord_demo_${user.id.slice(0, 6)}${i}`;
      const line = { dishId: d.id, name: d.name, quantity: 1, unitPrice: d.price, lineTotal: d.price, prepMinutes: d.prepMinutes };
      await db
        .insert(schema.confirmations)
        .values({ id: cid, userId: user.id, restaurantId: d.restaurantId, cartVersion: 0, lines: [line], subtotal: d.price, deliveryFee: 0, total: d.price, etaMinutes: d.prepMinutes + 15, address: user.address, expiresAt: placedAt, usedAt: placedAt })
        .onConflictDoNothing();
      await db
        .insert(schema.orders)
        .values({ id: oid, userId: user.id, restaurantId: d.restaurantId, confirmationId: cid, lines: [line], subtotal: d.price, deliveryFee: 0, total: d.price, address: user.address, prepMinutes: d.prepMinutes, travelMinutes: 15, etaMinutes: d.prepMinutes + 15, simSpeed: 1, status: "DELIVERED", placedAt, spiceRating: i === 1 ? "just_right" : null })
        .onConflictDoNothing();
    }
    await db.update(schema.users).set({ preferences: { spiceComfort: Math.max(1, other.spiceLevel), spiceRatings: 1 } }).where(eq(schema.users.id, user.id));
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
