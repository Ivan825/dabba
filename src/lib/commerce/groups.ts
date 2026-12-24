/**
 * Group orders: the host opens a shared link for one restaurant; friends add dishes without
 * an account. Every dish must be safe for the friend who picked it (their stated diet and
 * allergies) AND pass the host's own rules, because it goes into the host's cart through the
 * same addToCart, and the host previews and confirms the whole order as usual.
 */
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { newId } from "@/lib/ids";
import { dishViolations, normaliseAllergens, normaliseDiet, type Diet, withVeganDairy } from "@/lib/safety";
import { addToCart, clearCart, viewCart } from "./cart";
import { getDish, getMenu, getRestaurant, isOpen, loadCatalogue } from "./catalogue";
import { CommerceError } from "./errors";
import { loadActor, logGuardrail, type Actor } from "./users";

const GROUP_HOURS = 3;

export async function createGroup(host: Actor, restaurantId: string) {
  const r = await getRestaurant(restaurantId);
  if (!isOpen(r)) throw new CommerceError("RESTAURANT_CLOSED", `${r.name} is closed.`, "Pick an open restaurant.");
  await clearCart(host);
  const id = newId("grp", 6);
  await db.insert(schema.groupOrders).values({ id, hostId: host.id, restaurantId: r.id, expiresAt: new Date(Date.now() + GROUP_HOURS * 3600_000) });
  return { id, restaurant: { restaurant_id: r.id, name: r.name } };
}

async function loadGroup(id: string) {
  const [g] = await db.select().from(schema.groupOrders).where(eq(schema.groupOrders.id, id)).limit(1);
  if (!g) throw new CommerceError("NOT_FOUND", "This group order link is not valid.");
  const host = (await loadActor(g.hostId))!;
  const open = g.status === "open" && g.expiresAt.getTime() > Date.now();
  return { g, host, open };
}

/** What a guest sees: the restaurant's dishes safe for the host and for the guest's own rules. */
export async function groupView(id: string, guest: { diet?: string; allergens?: string[] } = {}) {
  const { g, host, open } = await loadGroup(id);
  const guestDiet = normaliseDiet(guest.diet) ?? "nonveg";
  const guestAllergens = withVeganDairy(guest.diet, normaliseAllergens(guest.allergens ?? []));
  const menu = await getMenu(host, g.restaurantId, { avoid_allergens: guestAllergens });
  const dishes = menu.dishes.filter((d) =>
    dishViolations({ id: d.dish_id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }, { diet: guestDiet, allergens: guestAllergens }).length === 0,
  );
  const items = await db.select().from(schema.groupItems).where(eq(schema.groupItems.groupId, g.id)).orderBy(asc(schema.groupItems.createdAt));
  const byGuest = new Map<string, { name: string; quantity: number; dish_id: string; price: number }[]>();
  for (const it of items) {
    const d = await getDish(it.dishId);
    const list = byGuest.get(it.guestName) ?? [];
    list.push({ name: d.name, quantity: it.quantity, dish_id: d.id, price: d.price * it.quantity });
    byGuest.set(it.guestName, list);
  }
  return {
    id: g.id,
    open,
    host: host.name.split(" ")[0],
    restaurant: menu.restaurant,
    expires_at: g.expiresAt.toISOString(),
    rules_note: `Dishes shown fit your choices and ${host.name.split(" ")[0]}'s (diet ${host.diet}${host.allergens.length ? `, no ${host.allergens.join(", ")}` : ""}), because it is one order to one table.`,
    dishes,
    guests: [...byGuest.entries()].map(([name, list]) => ({ name, items: list, total: list.reduce((s, x) => s + x.price, 0), done: (g.doneGuests ?? []).includes(name) })),
    everyone_done: byGuest.size > 0 && [...byGuest.keys()].every((n) => (g.doneGuests ?? []).includes(n)),
    total: items.length ? (await viewCart(host)).total : 0,
  };
}

export async function addGroupItem(id: string, input: { guest_name: string; dish_id: string; quantity?: number; diet?: string; allergens?: string[] }) {
  const { g, host, open } = await loadGroup(id);
  if (!open) throw new CommerceError("CONFIRMATION_EXPIRED", "This group order is closed.", "Ask the host for a new link.");
  const guestName = input.guest_name.trim().slice(0, 30);
  if (!guestName) throw new CommerceError("INVALID_INPUT", "Tell us your name first.");
  const dish = await getDish(input.dish_id);
  if (dish.restaurantId !== g.restaurantId) throw new CommerceError("INVALID_INPUT", "That dish is from a different restaurant.");
  const guestAllergens = withVeganDairy(input.diet, normaliseAllergens(input.allergens ?? []));
  const v = dishViolations(dish, { diet: normaliseDiet(input.diet) ?? "nonveg", allergens: guestAllergens });
  if (v.length) {
    await logGuardrail(host.id, "GROUP_GUEST_BLOCKED", "group", { dish_id: dish.id, guest: guestName });
    throw new CommerceError("DISH_UNSAFE", `Not added: ${v.map((x) => x.message).join(" ")}`);
  }
  // Through the host's cart, so every server rule (host diet and allergies, open restaurant, caps) applies.
  await addToCart(host, { dish_id: dish.id, quantity: input.quantity ?? 1, avoid_allergens: guestAllergens }, "group");
  const [existing] = await db
    .select()
    .from(schema.groupItems)
    .where(and(eq(schema.groupItems.groupId, g.id), eq(schema.groupItems.guestName, guestName), eq(schema.groupItems.dishId, dish.id)));
  if (existing) {
    await db.update(schema.groupItems).set({ quantity: existing.quantity + (input.quantity ?? 1) }).where(eq(schema.groupItems.id, existing.id));
  } else {
    await db.insert(schema.groupItems).values({
      groupId: g.id,
      guestName,
      guestDiet: normaliseDiet(input.diet) ?? "nonveg",
      guestAllergens: guestAllergens,
      dishId: dish.id,
      quantity: input.quantity ?? 1,
    });
  }
  return groupView(id, { diet: input.diet, allergens: input.allergens });
}

export async function closeGroup(host: Actor, id: string) {
  await db.update(schema.groupOrders).set({ status: "closed" }).where(and(eq(schema.groupOrders.id, id), eq(schema.groupOrders.hostId, host.id)));
}

/**
 * Which restaurant serves the whole table best? For every open restaurant in the host's city,
 * count the dishes each person (host plus every guest, with the rules they stated) could
 * order, and rank by the worst-served person: a place with 12 dishes for everyone beats one
 * with 20 for most and 1 for the Jain guest.
 */
export async function tableFit(id: string, extraGuests: { diet?: string; allergens?: string[] }[] = []) {
  const { g, host } = await loadGroup(id);
  const rows = await db.select().from(schema.groupItems).where(eq(schema.groupItems.groupId, g.id));
  const seen = new Map<string, { diet: Diet; allergens: string[] }>();
  for (const r of rows) seen.set(r.guestName, { diet: (normaliseDiet(r.guestDiet) ?? "nonveg") as Diet, allergens: r.guestAllergens ?? [] });
  const members = [
    { name: host.name.split(" ")[0], diet: host.diet, allergens: host.allergens },
    ...[...seen.entries()].map(([name, p]) => ({ name, ...p })),
    ...extraGuests.map((p, i) => ({ name: `guest ${i + 1}`, diet: (normaliseDiet(p.diet) ?? "nonveg") as Diet, allergens: normaliseAllergens(p.allergens ?? []) })),
  ];
  const cat = await loadCatalogue();
  const ranked = [...cat.restaurants.values()]
    .filter((r) => r.city === host.address.city && isOpen(r))
    .map((r) => {
      const dishes = cat.dishesByRestaurant.get(r.id) ?? [];
      const perMember = members.map((m) => ({
        name: m.name,
        count: dishes.filter((d) => dishViolations(d, host).length === 0 && dishViolations(d, { diet: m.diet, allergens: m.allergens }).length === 0).length,
      }));
      const worst = perMember.reduce((a, b) => (b.count < a.count ? b : a));
      return { restaurant_id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating, worst_served: worst, per_member: perMember };
    })
    .sort((a, b) => b.worst_served.count - a.worst_served.count || b.rating - a.rating);
  return { members: members.map((m) => ({ name: m.name, diet: m.diet, allergens: m.allergens })), current: g.restaurantId, best: ranked.slice(0, 3) };
}

/** A guest says they've finished picking (or takes it back). Only names that have picked count. */
export async function markGuestDone(id: string, guestName: string, done = true) {
  const { g, open } = await loadGroup(id);
  if (!open) throw new CommerceError("CONFIRMATION_EXPIRED", "This group order is closed.", "Ask the host for a new link.");
  const name = guestName.trim().slice(0, 40);
  const picked = await db.select({ n: schema.groupItems.guestName }).from(schema.groupItems).where(eq(schema.groupItems.groupId, g.id));
  if (!picked.some((p) => p.n === name)) throw new CommerceError("INVALID_INPUT", "Pick something first, then say you're done.");
  const set = new Set(g.doneGuests ?? []);
  if (done) set.add(name);
  else set.delete(name);
  await db.update(schema.groupOrders).set({ doneGuests: [...set] }).where(eq(schema.groupOrders.id, g.id));
  return { done: [...set] };
}
