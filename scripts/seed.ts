/**
 * Seed the catalogue from the official dataset (ids kept exactly) and create demo users.
 * Idempotent: safe to run on every deploy.
 *
 *   pnpm db:seed
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { cleanupThrowaways } from "../src/lib/cleanup";
import { defaultAddress, type City } from "../src/lib/geo";
import { sanitiseUntrustedText, type Diet } from "../src/lib/safety";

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

  const cleaned = await cleanupThrowaways();
  console.log(
    `Removed ${cleaned.users_removed} throwaway users older than 3 days. Seeded ${restaurantRows.length} restaurants (${flagged} descriptions had instruction-like text removed), ${dishRows.length} dishes, ${DEMO_USERS.length} demo users.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
