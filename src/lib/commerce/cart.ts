import { and, eq, sql } from "drizzle-orm";
import { assertInStock, sandboxViewer } from "./sold-out";
import { inr } from "@/lib/money";
import { db, schema, type Tx } from "@/db";
import type { CartConstraints, OrderLine } from "@/db/schema";
import { etaMinutes, travelMinutes } from "@/lib/geo";
import { dishViolations, normaliseAllergens, requiredAcks, stricterDiet, uncheckedAllergens, type Diet, type Profile } from "@/lib/safety";
import { getDish, getRestaurant, isOpen, loadCatalogue, type Dish, type Restaurant } from "./catalogue";
import { CommerceError } from "./errors";
import { checkCuisine, describeLimits } from "./delegation";
import { logGuardrail, profileSummary, type Actor } from "./users";

export const MAX_LINE_QUANTITY = 20;
export const MAX_CART_ITEMS = 50;
export const DELIVERY_FEE = 0; // free delivery in the pilot; kept as a column so it can change

export type CartView = Awaited<ReturnType<typeof viewCart>>;

async function ensureCart(tx: Tx, userId: string) {
  await tx.insert(schema.carts).values({ userId }).onConflictDoNothing();
  const [cart] = await tx.select().from(schema.carts).where(eq(schema.carts.userId, userId)).for("update");
  return cart;
}

/** Merge new limits into the cart's. Limits only ever tighten: allergens union, budget min, stricter diet. */
export function tightenConstraints(current: CartConstraints, extra: { avoid_allergens?: string[]; max_total?: number; diet?: Diet }): CartConstraints {
  const avoidAllergens = normaliseAllergens([...(current.avoidAllergens ?? []), ...(extra.avoid_allergens ?? [])]);
  const caps = [current.maxTotal, extra.max_total].filter((x): x is number => typeof x === "number" && x > 0);
  const diet = current.diet || extra.diet ? stricterDiet((current.diet as Diet) ?? "nonveg", extra.diet) : undefined;
  return {
    ...(avoidAllergens.length ? { avoidAllergens } : {}),
    ...(caps.length ? { maxTotal: Math.min(...caps) } : {}),
    ...(diet && diet !== "nonveg" ? { diet } : {}),
  };
}

/** Find a household member by name (case-insensitive). Members are set only by the person, on their profile. */
export function findMember(actor: Actor, name: string) {
  const m = actor.household.find((x) => x.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (!m) {
    throw new CommerceError(
      "NOT_FOUND",
      `${name} is not in this account's household.`,
      actor.household.length ? `Household members: ${actor.household.map((x) => x.name).join(", ")}.` : "The person can add household members on the Profile page.",
    );
  }
  return m;
}

/** Everyone a line is for, as rule sets: the member's own rules, tightened by anything stated for this order. */
export function eaterProfiles(actor: Actor, c: CartConstraints, forMembers: string[] = []): { who: string; profile: Profile }[] {
  if (!forMembers.length) return [{ who: "you", profile: effectiveProfile(actor, c) }];
  return forMembers.map((name) => {
    const m = findMember(actor, name);
    return {
      who: m.name,
      profile: { diet: stricterDiet(m.diet as Diet, c.diet as Diet | undefined), allergens: normaliseAllergens([...m.allergens, ...(c.avoidAllergens ?? [])]) },
    };
  });
}

/** Why this dish is unsafe for anyone it is for (empty = safe for all of them). */
export function lineViolations(actor: Actor, c: CartConstraints, dish: Dish, forMembers: string[] = []) {
  return eaterProfiles(actor, c, forMembers).flatMap(({ who, profile }) =>
    dishViolations(dish, profile).map((v) => (who === "you" ? v : { ...v, message: `For ${who}: ${v.message}` })),
  );
}

/** The rules a dish must pass for this cart: the profile, tightened by anything stated for this order. */
/** Allergens anyone this cart feeds avoids that the menu data can't check (the person, and household members with dishes). */
export function cartUncheckedAllergens(actor: Actor, c: CartConstraints, lines: { for?: string[] }[]) {
  const eaters = [eaterProfiles(actor, c), ...lines.map((l) => eaterProfiles(actor, c, l.for ?? []))].flat();
  return uncheckedAllergens(eaters.flatMap((e) => e.profile.allergens));
}

export function effectiveProfile(actor: Actor, c: CartConstraints): Profile {
  return { diet: stricterDiet(actor.diet, c.diet as Diet | undefined), allergens: normaliseAllergens([...actor.allergens, ...(c.avoidAllergens ?? [])]) };
}

/**
 * Change this cart's price cap. Only called by Genie's code when the person themself states a
 * new limit ("okay, up to ₹250") — never from a tool call, so a model cannot raise its own cap.
 */
export async function setCartPriceCap(actor: Actor, cap: number | null) {
  await db.insert(schema.carts).values({ userId: actor.id }).onConflictDoNothing();
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, actor.id));
  const { maxTotal: _old, ...rest } = cart.constraints ?? {};
  void _old;
  await db.update(schema.carts).set({ constraints: cap ? { ...rest, maxTotal: cap } : rest }).where(eq(schema.carts.userId, actor.id));
}

/**
 * Limits stated in a search (allergens, a stricter diet) also bind the cart until the order is
 * placed: an assistant that searched "no peanuts" can't then add a peanut dish by id because it
 * left avoid_allergens off add_to_cart. Only tightens; never touches the price cap.
 */
/**
 * The person took back an allergy said earlier in chat ("not allergic to gluten, just asking"):
 * drop it from the cart's own rules. Profile allergies are never removed here.
 */
export async function forgetChatAllergens(actor: Actor, allergens: readonly string[]) {
  const profile = new Set(normaliseAllergens(actor.allergens));
  const drop = new Set(normaliseAllergens([...allergens]).filter((a) => !profile.has(a)));
  if (!drop.size) return [];
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, actor.id));
  const before = cart?.constraints?.avoidAllergens ?? [];
  const dropped = before.filter((a) => drop.has(a));
  if (dropped.length) await db.update(schema.carts).set({ constraints: { ...cart!.constraints, avoidAllergens: before.filter((a) => !drop.has(a)) } }).where(eq(schema.carts.userId, actor.id));
  return dropped;
}

/** A new Genie chat with an empty cart starts from the profile alone: rules said in an earlier chat don't linger. */
export async function clearStaleCartRules(actor: Actor) {
  const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, actor.id));
  if (!cart || !cart.constraints || !Object.keys(cart.constraints).length) return false;
  const items = await db.select({ id: schema.cartItems.dishId }).from(schema.cartItems).where(eq(schema.cartItems.userId, actor.id)).limit(1);
  if (items.length) return false;
  await db.update(schema.carts).set({ constraints: {}, version: cart.version + 1 }).where(eq(schema.carts.userId, actor.id));
  return true;
}

export async function rememberSearchLimits(actor: Actor, stated: { avoid_allergens?: string[]; diet?: Diet; veg_only?: boolean }): Promise<boolean> {
  const diet = stated.veg_only ? stricterDiet("veg", stated.diet) : stated.diet;
  if (!stated.avoid_allergens?.length && !diet) return false;
  return db.transaction(async (tx) => {
    const cart = await ensureCart(tx, actor.id);
    const before = cart.constraints ?? {};
    const after = tightenConstraints(before, { avoid_allergens: stated.avoid_allergens, diet });
    if (JSON.stringify(after) === JSON.stringify(tightenConstraints(before, {}))) return false;
    await tx.update(schema.carts).set({ constraints: after }).where(eq(schema.carts.userId, actor.id));
    return true;
  });
}

export type CartLine = OrderLine & { dish: Dish };

/** Price a set of lines against the catalogue. Pure apart from the catalogue read. */
export function priceLines(items: { dishId: string; quantity: number; forMembers?: string[] }[], dishes: Map<string, Dish>): CartLine[] {
  return items.map((i) => {
    const dish = dishes.get(i.dishId);
    if (!dish) throw new CommerceError("NOT_FOUND", `Dish ${i.dishId} is no longer on the menu.`);
    return {
      dish,
      dishId: dish.id,
      name: dish.name,
      quantity: i.quantity,
      unitPrice: dish.price,
      lineTotal: dish.price * i.quantity,
      prepMinutes: dish.prepMinutes,
      ...(i.forMembers?.length ? { for: i.forMembers } : {}),
    };
  });
}

export function totals(lines: CartLine[], restaurant: Restaurant | null, to: { lat: number; lng: number }) {
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0);
  const prep = lines.length ? Math.max(...lines.map((l) => l.prepMinutes)) : 0;
  const travel = restaurant ? travelMinutes(restaurant, to) : 0;
  return {
    subtotal,
    deliveryFee: lines.length ? DELIVERY_FEE : 0,
    total: subtotal + (lines.length ? DELIVERY_FEE : 0),
    prepMinutes: prep,
    travelMinutes: travel,
    etaMinutes: restaurant && lines.length ? etaMinutes(prep, restaurant, to) : 0,
    itemCount: lines.reduce((s, l) => s + l.quantity, 0),
  };
}

async function readCart(tx: Tx | typeof db, actor: Actor) {
  const [cart] = await tx.select().from(schema.carts).where(eq(schema.carts.userId, actor.id)).limit(1);
  const items = cart
    ? await tx
        .select({ dishId: schema.cartItems.dishId, quantity: schema.cartItems.quantity, forMembers: schema.cartItems.forMembers })
        .from(schema.cartItems)
        .where(eq(schema.cartItems.userId, actor.id))
        .orderBy(schema.cartItems.addedAt)
    : [];
  const cat = await loadCatalogue();
  const restaurant = cart?.restaurantId ? (cat.restaurants.get(cart.restaurantId) ?? null) : null;
  const lines = priceLines(items, cat.dishes);
  return { cart, restaurant, lines, constraints: cart?.constraints ?? {}, version: cart?.version ?? 0 };
}

export async function viewCart(actor: Actor, tx: Tx | typeof db = db) {
  const { restaurant, lines, constraints, version } = await readCart(tx, actor);
  const t = totals(lines, restaurant, actor.address);
  const budget = constraints.maxTotal ?? actor.defaultBudget;
  const warnings: string[] = [];
  if (restaurant && !isOpen(restaurant)) warnings.push(`${restaurant.name} is closed; this cart cannot be ordered.`);
  if (restaurant && restaurant.city !== actor.address.city) {
    warnings.push(`${restaurant.name} is in ${restaurant.city} and you are in ${actor.address.city}: delivery takes about ${Math.round(t.etaMinutes / 60)} hours. Search shows only ${actor.address.city} restaurants.`);
  }
  for (const l of lines) {
    const v = lineViolations(actor, constraints, l.dish, l.for);
    if (v.length) warnings.push(...v.map((x) => x.message));
  }
  const unchecked = cartUncheckedAllergens(actor, constraints, lines);
  if (unchecked) warnings.push(unchecked.notice);
  const acks = requiredAcks(t.total, budget);
  if (acks.includes("OVER_BUDGET")) warnings.push(`Total ${inr(t.total)} is over the budget of ${inr(budget)}.`);
  if (acks.includes("HIGH_VALUE")) warnings.push(`Total ${inr(t.total)} is above ₹2,000; the person must confirm twice.`);
  return {
    restaurant: restaurant
      ? { restaurant_id: restaurant.id, name: restaurant.name, is_open: isOpen(restaurant), city: restaurant.city }
      : null,
    items: lines.map((l) => ({
      dish_id: l.dishId,
      name: l.name,
      quantity: l.quantity,
      unit_price: l.unitPrice,
      line_total: l.lineTotal,
      veg_type: l.dish.vegType,
      spice_level: l.dish.spiceLevel,
      allergens: l.dish.allergens,
      ...(l.for?.length ? { for: l.for } : {}),
      // A rule stated after this dish was added; the preview refuses the cart until it is swapped or removed.
      ...(() => {
        const v = lineViolations(actor, constraints, l.dish, l.for);
        return v.length ? { breaks_rules: v.map((x) => x.message) } : {};
      })(),
    })),
    item_count: t.itemCount,
    subtotal: t.subtotal,
    delivery_fee: t.deliveryFee,
    total: t.total,
    eta_minutes: t.etaMinutes,
    budget,
    limits: {
      diet: stricterDiet(actor.diet, constraints.diet as Diet | undefined),
      avoid_allergens: normaliseAllergens([...actor.allergens, ...(constraints.avoidAllergens ?? [])]),
      ...(constraints.maxTotal ? { max_total: constraints.maxTotal } : {}),
    },
    deliver_to: actor.address.line,
    cart_version: version,
    warnings,
    ...(unchecked ? { unchecked_allergens: unchecked } : {}),
    profile: profileSummary(actor),
    ...(describeLimits(actor) ? { assistant_limits: describeLimits(actor) } : {}),
  };
}

export type AddToCartInput = {
  dish_id: string;
  quantity?: number;
  /** "add" adds to any existing quantity; "set" sets it exactly (0 removes the dish). */
  mode?: "add" | "set";
  /** Empty the cart first when it holds another restaurant's dishes. */
  replace_cart?: boolean;
  avoid_allergens?: string[];
  max_total?: number;
  /** A stricter diet for this order; a looser one is ignored. */
  diet?: Diet;
  /** Retries with the same key return the first result instead of adding again. */
  idempotency_key?: string;
  /** A household member this dish is for; the dish must fit *their* diet and allergies. */
  for_member?: string;
};

export async function addToCart(actor: Actor, input: AddToCartInput, tool = "add_to_cart") {
  const mode = input.mode ?? "add";
  const qty = input.quantity ?? 1;
  if (!Number.isInteger(qty) || qty < 0 || qty > MAX_LINE_QUANTITY || (mode === "add" && qty === 0)) {
    throw new CommerceError(
      "QUANTITY_INVALID",
      `Quantity must be a whole number from ${mode === "add" ? 1 : 0} to ${MAX_LINE_QUANTITY}.`,
      'To remove a dish, call add_to_cart with mode "set" and quantity 0.',
    );
  }
  const dish = await getDish(input.dish_id);
  const restaurant = await getRestaurant(dish.restaurantId);
  // Removing a sold-out dish is always allowed; adding or raising it isn't.
  if (!(mode === "set" && qty === 0)) await assertInStock([{ id: dish.id, name: dish.name }], db, sandboxViewer(actor));

  return db.transaction(async (tx) => {
    const cart = await ensureCart(tx, actor.id);
    // The cart row is locked, so two retries with one key cannot both get past this check.
    const key = input.idempotency_key?.trim().slice(0, 100);
    const { idempotency_key: _k, ...request } = input;
    void _k;
    const fingerprint = JSON.stringify(Object.keys(request).sort().map((k) => [k, request[k as keyof typeof request]]));
    if (key) {
      const [seen] = await tx
        .select({ response: schema.idempotencyKeys.response, fingerprint: schema.idempotencyKeys.fingerprint })
        .from(schema.idempotencyKeys)
        .where(and(eq(schema.idempotencyKeys.userId, actor.id), eq(schema.idempotencyKeys.key, key)));
      // A retry must be the same request. Replaying an old answer to a different one would silently
      // drop whatever changed (another dish, or a new limit like max_total).
      if (seen?.fingerprint && seen.fingerprint !== fingerprint) {
        throw new CommerceError(
          "IDEMPOTENCY_KEY_REUSED",
          "This idempotency_key was already used for a different add_to_cart request.",
          "Use a new idempotency_key for a new request; reuse a key only to retry exactly the same call.",
        );
      }
      if (seen) return { ...(seen.response as CartView), replayed: true };
    }
    const constraints = tightenConstraints(cart.constraints, input);
    let eaters: string[] = [];

    const removing = mode === "set" && qty === 0;
    if (!removing) {
      // Guardrails run in code on every add, whatever the caller was told.
      // Who will eat it: the named household member (plus anyone it was already for), or the person.
      const [already] = await tx
        .select({ forMembers: schema.cartItems.forMembers })
        .from(schema.cartItems)
        .where(and(eq(schema.cartItems.userId, actor.id), eq(schema.cartItems.dishId, dish.id)));
      eaters = input.for_member ? [...new Set([...(already?.forMembers ?? []), findMember(actor, input.for_member).name])] : (already?.forMembers ?? []);
      const violations = lineViolations(actor, constraints, dish, eaters);
      if (violations.length) {
        await logGuardrail(actor.id, violations[0].code === "ALLERGEN" ? "ALLERGEN_BLOCKED" : "DIET_BLOCKED", tool, {
          dish_id: dish.id,
          violations,
        });
        const alternatives = await safeAlternatives(actor, dish, constraints.avoidAllergens, constraints.diet as Diet | undefined);
        throw new CommerceError(
          "DISH_UNSAFE",
          `Not added: ${violations.map((v) => v.message).join(" ")}`,
          alternatives.length
            ? "Tell the person why, and offer one of the safe alternatives listed."
            : "Tell the person why. Nothing similar at this restaurant is safe for them.",
          { violations, safe_alternatives: alternatives },
        );
      }
      await checkCuisine(actor, restaurant.cuisine, tool);
      if (!isOpen(restaurant)) {
        await logGuardrail(actor.id, "RESTAURANT_CLOSED", tool, { restaurant_id: restaurant.id });
        throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders.`, "Search for an open restaurant instead.");
      }
    }

    if (cart.restaurantId && cart.restaurantId !== restaurant.id && !removing) {
      const [{ n }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.cartItems)
        .where(eq(schema.cartItems.userId, actor.id));
      if (n > 0 && !input.replace_cart) {
        const current = await getRestaurant(cart.restaurantId);
        throw new CommerceError(
          "CART_OTHER_RESTAURANT",
          `The cart has dishes from ${current.name}; a cart holds one restaurant at a time.`,
          "If they want food from both restaurants, that is two orders: preview and place this one first (after their yes), then add the other restaurant's dishes. Otherwise ask whether to start a new cart, then call add_to_cart again with replace_cart: true.",
          { cart_restaurant_id: current.id },
        );
      }
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, actor.id));
    }

    const [existing] = await tx
      .select()
      .from(schema.cartItems)
      .where(and(eq(schema.cartItems.userId, actor.id), eq(schema.cartItems.dishId, dish.id)));
    const newQty = mode === "set" ? qty : (existing?.quantity ?? 0) + qty;
    if (newQty > MAX_LINE_QUANTITY) {
      throw new CommerceError("QUANTITY_INVALID", `At most ${MAX_LINE_QUANTITY} of one dish per order.`);
    }

    if (newQty === 0) {
      await tx.delete(schema.cartItems).where(and(eq(schema.cartItems.userId, actor.id), eq(schema.cartItems.dishId, dish.id)));
    } else if (existing) {
      await tx
        .update(schema.cartItems)
        .set({ quantity: newQty, forMembers: eaters })
        .where(and(eq(schema.cartItems.userId, actor.id), eq(schema.cartItems.dishId, dish.id)));
    } else {
      await tx.insert(schema.cartItems).values({ userId: actor.id, dishId: dish.id, quantity: newQty, forMembers: eaters });
    }

    // A conversation limit such as "under ₹300" is a hard cap on this cart.
    const after = await readCart(tx, actor);
    const t = totals(after.lines, restaurant, actor.address);
    if (t.itemCount > MAX_CART_ITEMS) {
      throw new CommerceError("QUANTITY_INVALID", `A cart holds at most ${MAX_CART_ITEMS} items.`);
    }
    if (constraints.maxTotal != null && t.total > constraints.maxTotal) {
      await logGuardrail(actor.id, "BUDGET_BLOCKED", tool, { total: t.total, max_total: constraints.maxTotal });
      // How many of this dish would fit, with everything else in the cart and the delivery fee.
      const others = t.total - dish.price * newQty;
      const fits = Math.max(0, Math.floor((constraints.maxTotal - others) / dish.price));
      const fitText =
        newQty > 1 && fits >= 1
          ? ` At most ${fits} of ${dish.name} fit (${inr(dish.price)} each${others > 0 ? `, with ${inr(others)} for the rest and delivery` : ""}).`
          : fits === 0
            ? ` Even one ${dish.name} doesn't fit with what else is in the cart.`
            : "";
      throw new CommerceError(
        "OVER_LIMIT",
        `Not added: the total would be ${inr(t.total)}, over the limit of ${inr(constraints.maxTotal)} set for this order.${fitText}`,
        fits >= 1 && newQty > 1 ? `Offer ${fits}, or ask the person to raise the limit.` : "Pick a cheaper dish or a smaller quantity, or ask the person to raise the limit.",
        { would_be_total: t.total, max_total: constraints.maxTotal, ...(newQty > 1 ? { fits_quantity: fits } : {}) },
      );
    }

    const remaining = after.lines.length;
    await tx
      .update(schema.carts)
      .set({
        restaurantId: remaining ? restaurant.id : null,
        constraints,
        version: sql`${schema.carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.carts.userId, actor.id));

    const view = await viewCart(actor, tx);
    if (key) await tx.insert(schema.idempotencyKeys).values({ userId: actor.id, key, fingerprint, response: view }).onConflictDoNothing();
    return view;
  });
}

/** Empty the cart (used after an order is placed and by the "clear" button). */
export async function clearCart(actor: Actor, tx: Tx | typeof db = db) {
  await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, actor.id));
  await tx
    .update(schema.carts)
    .set({ restaurantId: null, constraints: {}, version: sql`${schema.carts.version} + 1`, updatedAt: new Date() })
    .where(eq(schema.carts.userId, actor.id));
}

/** Up to three safe dishes from the same restaurant, closest in spice and price to the one refused. */
export async function safeAlternatives(actor: Actor, refused: Dish, extraAllergens: string[] = [], diet?: Diet) {
  const profile = effectiveProfile(actor, { avoidAllergens: extraAllergens, diet });
  const cat = await loadCatalogue();
  const r = cat.restaurants.get(refused.restaurantId)!;
  return (cat.dishesByRestaurant.get(refused.restaurantId) ?? [])
    .filter((d) => d.id !== refused.id && dishViolations(d, profile).length === 0)
    .map((d) => ({ d, score: Math.abs(d.spiceLevel - refused.spiceLevel) * 50 + Math.abs(d.price - refused.price) - d.rating * 10 }))
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map(({ d }) => ({
      dish_id: d.id,
      name: d.name,
      price: d.price,
      veg_type: d.vegType,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      eta_minutes: etaMinutes(d.prepMinutes, r, actor.address),
    }));
}

export { readCart };

export type AdjustGoal = "cheaper" | "faster" | "milder" | "safe";

/**
 * "Adjust my pick": swap one dish for the closest safe one from the same restaurant that is
 * cheaper, quicker to make, or less spicy, keeping the quantity. Same dish family first
 * (shared first word, e.g. "Paneer …"), then anything. Goes through addToCart, so every rule applies.
 */
export async function adjustPick(actor: Actor, dishId: string, goal: AdjustGoal) {
  const { lines, constraints } = await readCart(db, actor);
  const line = lines.find((l) => l.dishId === dishId.toUpperCase());
  if (!line) throw new CommerceError("NOT_FOUND", `${dishId} is not in the cart.`);
  const cat = await loadCatalogue();
  const profile = effectiveProfile(actor, constraints);
  const cur = line.dish;
  // "safe": a dish in the cart that breaks a rule stated after it was added ("no dairy" once the
  // paneer was in) is swapped for the closest dish here that fits, nearest in price.
  if (goal === "safe" && lineViolations(actor, constraints, cur, line.for).length === 0) {
    throw new CommerceError("INVALID_INPUT", `${cur.name} already fits your rules.`);
  }
  const family = cur.name.split(" ")[0].toLowerCase();
  const better = (d: Dish) =>
    goal === "safe" ? true : goal === "cheaper" ? d.price < cur.price : goal === "faster" ? d.prepMinutes < cur.prepMinutes : d.spiceLevel < cur.spiceLevel;
  const gap = (d: Dish) =>
    goal === "safe" ? Math.abs(cur.price - d.price) : goal === "cheaper" ? cur.price - d.price : goal === "faster" ? cur.prepMinutes - d.prepMinutes : cur.spiceLevel - d.spiceLevel;
  const candidates = (cat.dishesByRestaurant.get(cur.restaurantId) ?? []).filter((d) => d.id !== cur.id && better(d) && dishViolations(d, profile).length === 0 && !lines.some((l) => l.dishId === d.id));
  if (candidates.length === 0) {
    throw new CommerceError(
      "NOT_FOUND",
      goal === "safe" ? `Nothing at this restaurant fits your rules in place of ${cur.name}.` : `Nothing ${goal} than ${cur.name} at this restaurant fits your rules.`,
      goal === "safe" ? "Remove this dish, or search another restaurant." : "Keep this dish, or search another restaurant.",
    );
  }
  // Same family first, then the smallest step that achieves the goal, then rating.
  candidates.sort((a, b) => Number(b.name.toLowerCase().startsWith(family)) - Number(a.name.toLowerCase().startsWith(family)) || gap(a) - gap(b) || b.rating - a.rating);
  const pick = candidates[0];
  await addToCart(actor, { dish_id: cur.id, quantity: 0, mode: "set" }, "adjust");
  const cart = await addToCart(actor, { dish_id: pick.id, quantity: line.quantity }, "adjust");
  return { ...cart, adjusted: { from: cur.name, to: pick.name, goal } };
}
