import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Address } from "@/db/schema";
import { CommerceError } from "@/lib/commerce/errors";
import { type City, CITIES, defaultAddress, findLocality } from "@/lib/geo";

/**
 * An address book: saved delivery addresses, one of them in use. Switching to one in another city
 * is how someone orders for family elsewhere: search, ETAs and every check then use that address.
 * The cart is emptied on a switch of city (its restaurant can't deliver there).
 */
const MAX = 8;

async function load(userId: string) {
  const [u] = await db.select({ address: schema.users.address, saved: schema.users.savedAddresses }).from(schema.users).where(eq(schema.users.id, userId));
  return { current: u.address, saved: u.saved ?? [] };
}

export async function listAddresses(userId: string) {
  const { current, saved } = await load(userId);
  // The address in use is always in the book.
  const book = saved.some((a) => same(a, current)) ? saved : [current, ...saved];
  return { current, saved: book };
}

const same = (a: Address, b: Address) => a.label === b.label && a.city === b.city && a.locality === b.locality;

export async function addAddress(userId: string, input: { label: string; city: string; locality: string }) {
  const city = CITIES.find((c) => c.toLowerCase() === input.city.trim().toLowerCase()) as City | undefined;
  if (!city) throw new CommerceError("INVALID_INPUT", `Twiggy delivers in ${CITIES.join(", ")}.`);
  if (!findLocality(city, input.locality)) throw new CommerceError("INVALID_INPUT", `Twiggy doesn't deliver to "${input.locality}" in ${city}.`);
  const label = input.label.trim().slice(0, 30) || "Address";
  const { saved } = await listAddresses(userId);
  if (saved.some((a) => a.label.toLowerCase() === label.toLowerCase())) throw new CommerceError("INVALID_INPUT", `You already have an address called "${label}".`);
  if (saved.length >= MAX) throw new CommerceError("INVALID_INPUT", `At most ${MAX} saved addresses.`);
  const a = { ...defaultAddress(city, input.locality), label };
  await db.update(schema.users).set({ savedAddresses: [...saved, a] }).where(eq(schema.users.id, userId));
  return a;
}

/** Deliver to a saved address from now on. A change of city empties the cart. */
export async function useAddress(userId: string, label: string) {
  const { current, saved } = await listAddresses(userId);
  const a = saved.find((x) => x.label.toLowerCase() === label.toLowerCase());
  if (!a) throw new CommerceError("NOT_FOUND", `No saved address called "${label}".`);
  await db.update(schema.users).set({ address: a, savedAddresses: saved }).where(eq(schema.users.id, userId));
  if (a.city !== current.city) await db.delete(schema.cartItems).where(eq(schema.cartItems.userId, userId));
  // Any switch voids an open preview: it was priced and timed for the old address, and placing it
  // would deliver there. The person previews again for the new one.
  await db.update(schema.carts).set({ version: sql`${schema.carts.version} + 1` }).where(eq(schema.carts.userId, userId));
  return { current: a, cityChanged: a.city !== current.city };
}

export async function removeAddress(userId: string, label: string) {
  const { current, saved } = await listAddresses(userId);
  if (current.label.toLowerCase() === label.toLowerCase()) throw new CommerceError("INVALID_INPUT", "That's the address in use; switch to another first.");
  await db.update(schema.users).set({ savedAddresses: saved.filter((x) => x.label.toLowerCase() !== label.toLowerCase()) }).where(eq(schema.users.id, userId));
}
