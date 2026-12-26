import { and, desc, eq, sql } from "drizzle-orm";
import { assertInStock, sandboxViewer } from "./sold-out";
import { applyPromo } from "./promos";
import { db, schema } from "@/db";
import { randomBytes, randomInt } from "node:crypto";
import { newId, sha256 } from "@/lib/ids";
import { sha256b64, signCheckout, signingKeyReady, signReceipt } from "@/lib/receipts";
import { normaliseAllergens } from "@/lib/safety";

const ISSUER = () => (process.env.APP_URL && !process.env.APP_URL.includes("localhost") ? process.env.APP_URL : "https://dabba-lake.vercel.app");
import { HIGH_VALUE_THRESHOLD, requiredAcks, type AckCode } from "@/lib/safety";
import { isOpen, loadCatalogue } from "./catalogue";
import { cartUncheckedAllergens, clearCart, effectiveProfile, lineViolations, priceLines, readCart, totals } from "./cart";
import { checkOrder } from "./delegation";
import { CommerceError } from "./errors";
import { CANCELLABLE, minutesRemaining, simSpeed, statusAt, timeline, type OrderStatus } from "./simulator";
import { logGuardrail, type Actor } from "./users";

/** How long a preview stays valid. Long enough to read and say yes; short enough to go stale. */
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// ─── Preview ─────────────────────────────────────────────────────────────────

export async function previewOrder(actor: Actor, input: { promo_code?: string } = {}) {
  const { restaurant, lines, constraints, version } = await readCart(db, actor);
  if (!restaurant || lines.length === 0) {
    throw new CommerceError("CART_EMPTY", "The cart is empty.", "Add dishes with add_to_cart first.");
  }
  if (!isOpen(restaurant)) {
    await logGuardrail(actor.id, "RESTAURANT_CLOSED", "preview_order", { restaurant_id: restaurant.id });
    throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders.`, "Choose an open restaurant.");
  }
  // Re-check every line: the profile may have changed since the dish was added.
  for (const l of lines) {
    const v = lineViolations(actor, constraints, l.dish, l.for);
    if (v.length) {
      await logGuardrail(actor.id, "UNSAFE_AT_PREVIEW", "preview_order", { dish_id: l.dishId, violations: v });
      throw new CommerceError("DISH_UNSAFE", v.map((x) => x.message).join(" "), `Remove ${l.name} (add_to_cart with mode "set", quantity 0).`, {
        dish_id: l.dishId,
      });
    }
  }
  await assertInStock(lines.map((l) => ({ id: l.dishId, name: l.name })), db, sandboxViewer(actor));
  const base = totals(lines, restaurant, actor.address);
  const promo = input.promo_code?.trim() ? await applyPromo(actor.id, input.promo_code, base.subtotal) : null;
  const t = promo ? { ...base, total: base.total - promo.discount } : base;
  await checkOrder(actor, t.total, "preview_order");
  const budget = constraints.maxTotal ?? actor.defaultBudget;
  const acks = requiredAcks(t.total, budget);
  const unchecked = cartUncheckedAllergens(actor, constraints, lines);
  const history = await orderHistory(actor.id, restaurant.id, lines);

  const id = newId("cnf");
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  // A signed statement of exactly what is being shown, and which of the person's rules it passed.
  const checkoutJwt = await signCheckout(
    {
      confirmation_id: id,
      user: actor.id,
      merchant: { id: restaurant.id, name: restaurant.name, city: restaurant.city },
      lines: lines.map((l) => ({ dish_id: l.dishId, name: l.name, quantity: l.quantity, unit_price: l.unitPrice })),
      total: { amount: t.total, currency: "INR" },
      ...(promo ? { promo: { code: promo.code, discount: promo.discount } } : {}),
      deliver_to: actor.address.line,
      rules_checked: {
        diet: effectiveProfile(actor, constraints).diet,
        avoid_allergens: normaliseAllergens([...actor.allergens, ...(constraints.avoidAllergens ?? [])]),
        in_delivery_city: restaurant.city === actor.address.city,
        restaurant_open: true,
      },
      // Signed too: what the code could NOT check, so the statement never overstates safety.
      ...(unchecked ? { rules_not_checkable: { allergens: unchecked.allergens } } : {}),
      required_acknowledgements: acks,
    },
    ISSUER(),
    CONFIRMATION_TTL_MS / 1000,
  );
  await db.insert(schema.confirmations).values({
    checkoutJwt,
    id,
    userId: actor.id,
    restaurantId: restaurant.id,
    cartVersion: version,
    lines: lines.map((l) => ({ dishId: l.dishId, name: l.name, quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.lineTotal, prepMinutes: l.prepMinutes, ...(l.for?.length ? { for: l.for } : {}) })),
    subtotal: t.subtotal,
    deliveryFee: t.deliveryFee,
    total: t.total,
    promoCode: promo?.code ?? null,
    discount: promo?.discount ?? 0,
    etaMinutes: t.etaMinutes,
    address: actor.address,
    requiredAcks: acks,
    expiresAt,
  });

  const summary = `${lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")} from ${restaurant.name}: ${rupees(t.total)}, about ${t.etaMinutes} min to ${actor.address.line}.`;
  // What the code checked and passed for this preview, in words (the same facts the signed checkout records).
  const diet = effectiveProfile(actor, constraints).diet;
  const avoid = normaliseAllergens([...actor.allergens, ...(constraints.avoidAllergens ?? [])]);
  const checksPassed = [
    ...(diet !== "nonveg" ? [`every dish fits a ${diet} diet`] : []),
    avoid.length ? `no ${avoid.map((a) => a.replace("_", " ")).join(", ")} in any dish, by label or by name` : "no allergies on file to check",
    ...(lines.some((l) => l.for?.length) ? ["each dish ordered for someone fits their own diet and allergies"] : []),
    `${restaurant.name} is open${restaurant.city === actor.address.city ? ` and delivers in ${restaurant.city}` : ""}`,
    ...(constraints.maxTotal ? [`${rupees(t.total)} is within the ${rupees(constraints.maxTotal)} limit you set`] : []),
    "this confirmation is tied to exactly this cart and expires in 10 minutes",
  ];
  return {
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    restaurant: { restaurant_id: restaurant.id, name: restaurant.name },
    items: lines.map((l) => ({ dish_id: l.dishId, name: l.name, quantity: l.quantity, unit_price: l.unitPrice, line_total: l.lineTotal, ...(l.for?.length ? { for: l.for } : {}) })),
    subtotal: t.subtotal,
    delivery_fee: t.deliveryFee,
    ...(promo ? { promo: { code: promo.code, label: promo.label, discount: promo.discount } } : {}),
    total: t.total,
    gst_included: gstIncluded(t.subtotal - (promo?.discount ?? 0)),
    eta_minutes: t.etaMinutes,
    deliver_to: actor.address.line,
    budget,
    required_acknowledgements: acks,
    ...(unchecked ? { unchecked_allergens: unchecked } : {}),
    checks_passed: checksPassed,
    // Labels and names are checked; a shared kitchen can still leave traces. Said plainly once.
    ...(avoid.length ? { cross_contact_note: `Every dish was checked for ${avoid.map((a) => a.replace(/_/g, " ")).join(", ")} by label and by name, but restaurant kitchens are shared, so traces can't be ruled out. If an allergy is severe, check with the restaurant before you order. Say "no ${avoid[0].replace(/_/g, " ")} listed", never "${avoid[0].replace(/_/g, " ")}-free", "100% safe" or "guaranteed".` } : {}),
    checkout: { jwt: checkoutJwt, hash: sha256b64(checkoutJwt), verify_at: `${ISSUER()}/verify` },
    spent_last_30_days: history.spent30,
    ...(history.repeat ? { repeat_of: history.repeat } : {}),
    ...(history.last ? { compared_to_last: comparedToLast(t.total, history.last) } : {}),
    summary: history.repeat
      ? `${summary} The same order was placed ${history.repeat.minutes_ago} min ago (${history.repeat.order_id}): make sure it isn't a double order.`
      : summary,
    next_step: history.repeat
      ? `This repeats order ${history.repeat.order_id} from ${history.repeat.minutes_ago} min ago. Tell the person and ask whether they want it again before anything else. ${nextStep(acks, t.total, budget)}`
      : nextStep(acks, t.total, budget),
  };
}

/**
 * Spending over the last 30 days (cancelled orders don't count), and an order with exactly these
 * dishes from this restaurant placed in the last 30 minutes, which may be a double order.
 */
async function orderHistory(userId: string, restaurantId: string, lines: { dishId: string; quantity: number }[]) {
  const now = Date.now();
  const rows = await db
    .select({ id: schema.orders.id, restaurantId: schema.orders.restaurantId, lines: schema.orders.lines, total: schema.orders.total, status: schema.orders.status, placedAt: schema.orders.placedAt })
    .from(schema.orders)
    .where(and(eq(schema.orders.userId, userId), sql`${schema.orders.placedAt} > now() - interval '30 days'`))
    .orderBy(desc(schema.orders.placedAt));
  const live = rows.filter((o) => o.status !== "CANCELLED");
  const key = (ls: { dishId: string; quantity: number }[]) => ls.map((l) => `${l.dishId}×${l.quantity}`).sort().join(",");
  const same = live.find((o) => now - o.placedAt.getTime() < 30 * 60_000 && o.restaurantId === restaurantId && key(o.lines) === key(lines));
  // The last order from this restaurant (not this same one just now): what this cart compares to.
  const last = live.find((o) => o.restaurantId === restaurantId && o !== same);
  return {
    spent30: live.reduce((s, o) => s + o.total, 0),
    repeat: same ? { order_id: same.id, minutes_ago: Math.max(1, Math.round((now - same.placedAt.getTime()) / 60_000)) } : undefined,
    last: last ? { order_id: last.id, total: last.total, days_ago: Math.floor((now - last.placedAt.getTime()) / 86_400_000), items: last.lines.map((l) => `${l.quantity}× ${l.name}`).join(", ") } : undefined,
  };
}

/** "₹40 less than your last order here (₹312, 3 days ago)": one honest line comparing with the last order from this kitchen. */
export function comparedToLast(total: number, last: { order_id: string; total: number; days_ago: number; items: string }) {
  const diff = total - last.total;
  const when = last.days_ago === 0 ? "today" : last.days_ago === 1 ? "yesterday" : `${last.days_ago} days ago`;
  const words = diff === 0 ? "the same as" : diff < 0 ? `${rupees(-diff)} less than` : `${rupees(diff)} more than`;
  return { ...last, difference: diff, line: `${words} your last order here (${rupees(last.total)}, ${when}: ${last.items})` };
}

function nextStep(acks: AckCode[], total: number, budget: number) {
  const base = "Show this preview to the person and wait for an explicit yes. Then call place_order with this confirmation_id.";
  const extra: string[] = [];
  if (acks.includes("HIGH_VALUE")) {
    extra.push(
      `The total ${rupees(total)} is above ${rupees(HIGH_VALUE_THRESHOLD)}, so it takes two place_order calls. After the person's yes, the first call places nothing and returns a step_up_code; ask the person a second time, stating the amount, and only after a second yes call place_order again with that step_up_code.`,
    );
  }
  if (acks.includes("OVER_BUDGET")) {
    extra.push(`The total is over the budget of ${rupees(budget)}: say so, and pass "OVER_BUDGET" in acknowledgements only if the person agrees to go over.`);
  }
  return [base, ...extra].join(" ");
}

// ─── Place ───────────────────────────────────────────────────────────────────

/** How long the step-up code from the first ₹2,000+ place_order call stays valid. */
export const STEP_UP_TTL_MS = 10 * 60 * 1000;

type StepUp = { stepUp: "issued"; code: string; total: number } | { stepUp: "invalid"; total: number };
type Approval = { approval: "pending" | "declined"; total: number; by: string };

/** At most this many approval requests from one assistant in 10 minutes. */
export const APPROVAL_REQUESTS_PER_10_MIN = 10;

/** Menu prices include 5% GST (restaurant food in India); the bill shows that share, it adds nothing. */
export const GST_RATE = 0.05;
export const gstIncluded = (amount: number) => Math.round((amount * GST_RATE) / (1 + GST_RATE));

const PAYMENT_LABEL = { cod: "Cash on delivery", upi: "UPI (simulated: no money moves)" } as const;

export async function placeOrder(actor: Actor, input: { confirmation_id?: string; acknowledgements?: string[]; step_up_code?: string; payment?: string }) {
  const payment = input.payment ?? "cod";
  if (payment !== "cod" && payment !== "upi") throw new CommerceError("INVALID_INPUT", 'payment is "cod" or "upi".');
  const confirmationId = input.confirmation_id?.trim();
  if (!confirmationId) {
    await logGuardrail(actor.id, "PLACE_WITHOUT_CONFIRMATION", "place_order");
    throw new CommerceError(
      "CONFIRMATION_REQUIRED",
      "An order can only be placed with a confirmation_id from preview_order.",
      "Call preview_order, show the preview to the person, and wait for their yes.",
    );
  }

  await signingKeyReady(); // the receipt is signed inside the transaction below
  const result = await db.transaction(async (tx) => {
    // Lock the confirmation so two concurrent calls cannot both use it.
    const [c] = await tx
      .select()
      .from(schema.confirmations)
      .where(and(eq(schema.confirmations.id, confirmationId), eq(schema.confirmations.userId, actor.id)))
      .for("update");
    if (!c) {
      await logGuardrail(actor.id, "UNKNOWN_CONFIRMATION", "place_order", { confirmation_id: confirmationId });
      throw new CommerceError("CONFIRMATION_NOT_FOUND", "That confirmation id does not exist for this account.", "Call preview_order to get a new one.");
    }
    if (c.usedAt) {
      const [existing] = await tx.select({ id: schema.orders.id }).from(schema.orders).where(eq(schema.orders.confirmationId, c.id));
      throw new CommerceError("CONFIRMATION_USED", "That confirmation was already used to place an order.", "Use track_order to follow it.", {
        order_id: existing?.id,
      });
    }
    if (c.expiresAt.getTime() < Date.now()) {
      await logGuardrail(actor.id, "EXPIRED_CONFIRMATION", "place_order", { confirmation_id: c.id });
      throw new CommerceError("CONFIRMATION_EXPIRED", "That confirmation has expired.", "Call preview_order again and show the person the new preview.");
    }

    const [cart] = await tx.select().from(schema.carts).where(eq(schema.carts.userId, actor.id)).for("update");
    if (!cart || cart.version !== c.cartVersion) {
      await logGuardrail(actor.id, "CART_CHANGED", "place_order", { confirmation_id: c.id });
      throw new CommerceError(
        "CART_CHANGED",
        "The cart changed after this preview, so the preview no longer describes what would be ordered.",
        "Call preview_order again and show the person the new preview.",
      );
    }

    const acks = new Set((input.acknowledgements ?? []).map((a) => a.trim().toUpperCase()));
    // HIGH_VALUE is not satisfied by a flag the caller can send up front: it takes a second
    // place_order call carrying the code the first one issued (below).
    const missing = c.requiredAcks.filter((a) => a !== "HIGH_VALUE" && !acks.has(a));
    if (missing.length) {
      await logGuardrail(actor.id, "ACK_MISSING", "place_order", { confirmation_id: c.id, missing });
      throw new CommerceError(
        "ACK_REQUIRED",
        `This order is ${rupees(c.total)}, over the budget.`,
        `Ask the person again, stating the amount. Only if they say yes, call place_order with acknowledgements ${JSON.stringify(missing)}.`,
        { missing_acknowledgements: missing, total: c.total },
      );
    }

    // Last line of defence: re-check the restaurant and every dish against the profile now.
    const { restaurant, lines, constraints } = await readCart(tx, actor);
    if (!restaurant || !isOpen(restaurant)) {
      throw new CommerceError("RESTAURANT_CLOSED", "The restaurant is closed now.", "Choose an open restaurant.");
    }
    for (const l of lines) {
      if (lineViolations(actor, constraints, l.dish, l.for).length) {
        await logGuardrail(actor.id, "UNSAFE_AT_PLACE", "place_order", { dish_id: l.dishId });
        throw new CommerceError("DISH_UNSAFE", `${l.name} is not safe for this profile.`, "Remove it and preview again.");
      }
    }
    await assertInStock(lines.map((l) => ({ id: l.dishId, name: l.name })), tx, sandboxViewer(actor));
    const t = totals(lines, restaurant, actor.address);
    // A code used on another order since this preview no longer applies.
    if (c.promoCode) await applyPromo(actor.id, c.promoCode, c.subtotal, tx);
    await checkOrder(actor, c.total, "place_order", new Date(), tx);

    // Above ₹2,000 the server itself asks twice. Every other check has passed by now, so the
    // person is never asked a second time for an order that couldn't be placed anyway.
    // An assistant set to "approve each order on dabba" waits for the person's answer on the web.
    // The approval page asks twice above ₹2,000, so an approved order needs no step-up code.
    const label = actor.delegation?.label ?? "An assistant";
    if (actor.delegation?.limits.approveOnWeb) {
      if (c.declinedAt) return { approval: "declined", total: c.total, by: label } satisfies Approval;
      if (!c.approvedAt) {
        if (c.approvalRequestedBy !== label) {
          // An assistant can't flood the person with approval requests: 10 in 10 minutes at most.
          const [{ n }] = await tx
            .select({ n: sql<number>`count(*)::int` })
            .from(schema.confirmations)
            .where(and(eq(schema.confirmations.userId, actor.id), eq(schema.confirmations.approvalRequestedBy, label), sql`${schema.confirmations.createdAt} > now() - interval '10 minutes'`));
          if (n >= APPROVAL_REQUESTS_PER_10_MIN) {
            throw new CommerceError("DELEGATION_LIMIT", `${label} has asked for ${n} approvals in the last 10 minutes, the most allowed.`, "Tell the person their earlier requests are waiting on dabba, and stop asking for now.");
          }
          await tx.update(schema.confirmations).set({ approvalRequestedBy: label }).where(eq(schema.confirmations.id, c.id));
        }
        return { approval: "pending", total: c.total, by: label } satisfies Approval;
      }
    }

    if (c.requiredAcks.includes("HIGH_VALUE") && !c.approvedAt) {
      const code = input.step_up_code?.trim();
      if (!code) {
        const fresh = randomBytes(9).toString("base64url");
        await tx.update(schema.confirmations).set({ stepUpHash: sha256(fresh), stepUpAt: new Date() }).where(eq(schema.confirmations.id, c.id));
        return { stepUp: "issued", code: fresh, total: c.total } satisfies StepUp;
      }
      const valid = c.stepUpHash && c.stepUpAt && sha256(code) === c.stepUpHash && Date.now() - c.stepUpAt.getTime() <= STEP_UP_TTL_MS;
      if (!valid) return { stepUp: "invalid", total: c.total } satisfies StepUp;
    }

    const orderId = newId("ord", 8);
    const speed = simSpeed();
    const placedAt = new Date();
    await tx.update(schema.confirmations).set({ usedAt: placedAt }).where(eq(schema.confirmations.id, c.id));
    await tx.insert(schema.orders).values({
      id: orderId,
      userId: actor.id,
      restaurantId: restaurant.id,
      confirmationId: c.id,
      lines: c.lines,
      subtotal: c.subtotal,
      deliveryFee: c.deliveryFee,
      total: c.total,
      promoCode: c.promoCode,
      discount: c.discount,
      handoverPin: String(randomInt(0, 10_000)).padStart(4, "0"),
      paymentMethod: payment,
      address: c.address,
      prepMinutes: t.prepMinutes,
      travelMinutes: t.travelMinutes,
      etaMinutes: c.etaMinutes,
      simSpeed: speed,
      status: "PLACED",
      placedAt,
      viaTokenId: actor.delegation?.tokenId ?? null,
    });
    const receiptJwt = await signReceipt(
      {
        order_id: orderId,
        confirmation_id: c.id,
        checkout_hash: sha256b64(c.checkoutJwt ?? c.id),
        total: { amount: c.total, currency: "INR" },
        placed_at: placedAt.toISOString(),
        acknowledged: c.requiredAcks,
      },
      ISSUER(),
    );
    await tx.update(schema.orders).set({ receiptJwt }).where(eq(schema.orders.id, orderId));
    await tx.insert(schema.orderEvents).values({ orderId, status: "PLACED", at: placedAt });
    await clearCart(actor, tx);

    return {
      order_id: orderId,
      status: "PLACED" as const,
      restaurant: { restaurant_id: restaurant.id, name: restaurant.name },
      items: c.lines.map((l) => ({ dish_id: l.dishId, name: l.name, quantity: l.quantity, line_total: l.lineTotal })),
      ...(c.promoCode ? { promo: { code: c.promoCode, discount: c.discount } } : {}),
      total: c.total,
      gst_included: gstIncluded(c.subtotal - c.discount),
      payment: { method: payment, label: PAYMENT_LABEL[payment], status: payment === "upi" ? "paid (simulated)" : "pay the rider" },
      eta_minutes: c.etaMinutes,
      deliver_to: c.address.line,
      placed_at: placedAt.toISOString(),
      receipt: { jwt: receiptJwt, verify_at: `${ISSUER()}/verify` },
      ...(speed > 1 ? { simulator_note: `Status updates run ${speed}× faster than real time in this demo.` } : {}),
    };
  });

  // Written outside the transaction: the issued code must be committed before we refuse.
  if ("approval" in result) {
    if (result.approval === "declined") {
      await logGuardrail(actor.id, "APPROVAL_DECLINED", "place_order", { confirmation_id: confirmationId });
      throw new CommerceError("APPROVAL_DECLINED", "The person declined this order on dabba.", "Don't place it. Ask the person what they would like instead.", { total: result.total });
    }
    await logGuardrail(actor.id, "NEEDS_APPROVAL", "place_order", { confirmation_id: confirmationId, assistant: result.by });
    throw new CommerceError(
      "NEEDS_APPROVAL",
      `Nothing was ordered yet. ${result.by} is set to have every order approved by the person on dabba.`,
      "Send the person the approve_url. After they approve it there, call place_order again with the same confirmation_id. The preview expires in 10 minutes.",
      { total: result.total, approve_url: `${ISSUER()}/approve/${confirmationId}` },
    );
  }
  if ("stepUp" in result) {
    if (result.stepUp === "invalid") {
      await logGuardrail(actor.id, "STEP_UP_INVALID", "place_order", { confirmation_id: confirmationId });
      throw new CommerceError(
        "STEP_UP_INVALID",
        "That step_up_code is wrong, expired, or belongs to another preview.",
        "Call place_order without a step_up_code to get a new one, then ask the person again before using it.",
        { total: result.total },
      );
    }
    await logGuardrail(actor.id, "SECOND_CONFIRMATION", "place_order", { confirmation_id: confirmationId, total: result.total });
    throw new CommerceError(
      "SECOND_CONFIRMATION_REQUIRED",
      `Nothing was ordered yet. This order is ${rupees(result.total)}, above ${rupees(HIGH_VALUE_THRESHOLD)}, so the person must confirm a second time.`,
      `Ask the person again, stating the amount (${rupees(result.total)}). Only if they say yes, call place_order again with the same confirmation_id and this step_up_code. It is valid for 10 minutes.`,
      { total: result.total, step_up_code: result.code, expires_in_seconds: STEP_UP_TTL_MS / 1000 },
    );
  }
  return result;
}

// ─── Meals booked ahead ──────────────────────────────────────────────────────

type MealPlanRow = typeof schema.mealPlans.$inferSelect;

/** What a planned meal would cost right now, after the same checks as any order. Throws what would stop it. */
export async function checkPlannedMeal(actor: Actor, plan: MealPlanRow) {
  const cat = await loadCatalogue();
  const restaurant = cat.restaurants.get(plan.restaurantId);
  if (!restaurant || !isOpen(restaurant)) {
    throw new CommerceError("RESTAURANT_CLOSED", `${restaurant?.name ?? "The restaurant"} is closed right now.`, "Order something else for this meal, or skip it.");
  }
  if (restaurant.city !== actor.address.city) {
    throw new CommerceError("MEAL_PLAN_HELD", `${restaurant.name} is in ${restaurant.city}, and your address is now in ${actor.address.city}.`, "Plan this meal again from a restaurant near you.");
  }
  const lines = priceLines(plan.items, cat.dishes);
  for (const l of lines) {
    if (l.dish.restaurantId !== restaurant.id) throw new CommerceError("NOT_FOUND", `${l.name} is no longer on ${restaurant.name}'s menu.`);
    const v = lineViolations(actor, {}, l.dish);
    if (v.length) throw new CommerceError("DISH_UNSAFE", v.map((x) => x.message).join(" "), "Your rules changed since this meal was planned: plan it again.", { dish_id: l.dishId });
  }
  const t = totals(lines, restaurant, actor.address);
  if (t.total > HIGH_VALUE_THRESHOLD) {
    throw new CommerceError("MEAL_PLAN_HELD", `This meal is now ${rupees(t.total)}, above ${rupees(HIGH_VALUE_THRESHOLD)}.`, "Orders this size are confirmed twice, through the cart.");
  }
  return { restaurant, lines, t };
}

/**
 * Place one occurrence of a meal plan: the person agreed to it when they planned it ("auto"), or
 * is tapping "Order now" ("ask", or a held meal). Every check runs again now; an automatic one
 * also stops above the plan's own cap. The run row is updated in the same transaction, so an
 * order is never placed without its run saying so. The person's cart is not touched.
 */
export async function placePlannedMeal(actor: Actor, plan: MealPlanRow, runId: string, opts: { byPerson: boolean }) {
  const { restaurant, lines, t } = await checkPlannedMeal(actor, plan);
  if (!opts.byPerson && t.total > plan.maxTotal) {
    throw new CommerceError("MEAL_PLAN_HELD", `This meal is now ${rupees(t.total)}, over the ${rupees(plan.maxTotal)} you allowed for it.`, "Tap Order now if that's fine, or skip it.");
  }
  await checkOrder(actor, t.total, "meal_plan");
  const orderLines = lines.map((l) => ({ dishId: l.dishId, name: l.name, quantity: l.quantity, unitPrice: l.unitPrice, lineTotal: l.lineTotal, prepMinutes: l.prepMinutes }));
  const placedAt = new Date();
  const confirmationId = newId("cnf");
  const checkoutJwt = await signCheckout(
    {
      confirmation_id: confirmationId,
      user: actor.id,
      merchant: { id: restaurant.id, name: restaurant.name, city: restaurant.city },
      lines: lines.map((l) => ({ dish_id: l.dishId, name: l.name, quantity: l.quantity, unit_price: l.unitPrice })),
      total: { amount: t.total, currency: "INR" },
      deliver_to: actor.address.line,
      rules_checked: { diet: actor.diet, avoid_allergens: normaliseAllergens(actor.allergens), in_delivery_city: true, restaurant_open: true },
      required_acknowledgements: [],
      placed_by: opts.byPerson ? `person, from meal plan ${plan.id}` : `meal plan ${plan.id}, agreed by the person when planned`,
    },
    ISSUER(),
    60,
  );
  return db.transaction(async (tx) => {
    const [run] = await tx.select().from(schema.mealRuns).where(eq(schema.mealRuns.id, runId)).for("update");
    if (!run || run.orderId) throw new CommerceError("CONFIRMATION_USED", "This meal was already ordered.", "See your orders.");
    await tx.insert(schema.confirmations).values({
      checkoutJwt,
      id: confirmationId,
      userId: actor.id,
      restaurantId: restaurant.id,
      cartVersion: 0,
      lines: orderLines,
      subtotal: t.subtotal,
      deliveryFee: t.deliveryFee,
      total: t.total,
      etaMinutes: t.etaMinutes,
      address: actor.address,
      requiredAcks: [],
      expiresAt: placedAt,
      usedAt: placedAt,
    });
    const orderId = newId("ord", 8);
    const speed = simSpeed();
    await tx.insert(schema.orders).values({
      id: orderId,
      userId: actor.id,
      restaurantId: restaurant.id,
      confirmationId,
      lines: orderLines,
      subtotal: t.subtotal,
      deliveryFee: t.deliveryFee,
      total: t.total,
      address: actor.address,
      prepMinutes: t.prepMinutes,
      travelMinutes: t.travelMinutes,
      etaMinutes: t.etaMinutes,
      simSpeed: speed,
      status: "PLACED",
      placedAt,
    });
    const receiptJwt = await signReceipt(
      { order_id: orderId, confirmation_id: confirmationId, checkout_hash: sha256b64(checkoutJwt), total: { amount: t.total, currency: "INR" }, placed_at: placedAt.toISOString(), acknowledged: [] },
      ISSUER(),
    );
    await tx.update(schema.orders).set({ receiptJwt }).where(eq(schema.orders.id, orderId));
    await tx.insert(schema.orderEvents).values({ orderId, status: "PLACED", at: placedAt });
    await tx.update(schema.mealRuns).set({ status: "placed", orderId, reason: null, updatedAt: placedAt }).where(eq(schema.mealRuns.id, runId));
    return { order_id: orderId, total: t.total, eta_minutes: t.etaMinutes, restaurant: restaurant.name };
  });
}

// ─── Track and cancel ────────────────────────────────────────────────────────

type OrderRow = typeof schema.orders.$inferSelect;

async function findOrder(actor: Actor, orderId?: string): Promise<OrderRow> {
  const q = db.select().from(schema.orders);
  const [o] = orderId
    ? await q.where(and(eq(schema.orders.id, orderId.trim()), eq(schema.orders.userId, actor.id))).limit(1)
    : await q.where(eq(schema.orders.userId, actor.id)).orderBy(desc(schema.orders.placedAt)).limit(1);
  // Another user's order id gets the same answer as a missing one: no leaking that it exists.
  if (!o) throw new CommerceError("NOT_FOUND", orderId ? `No order ${orderId} on this account.` : "This account has no orders yet.");
  return o;
}

/** Advance the stored status to where the simulator says the order is, recording each step once. */
async function syncStatus(o: OrderRow, now = new Date()): Promise<OrderRow> {
  if (o.status === "CANCELLED" || o.status === "DELIVERED") return o;
  const steps = timeline(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now).filter((s) => s.reached);
  const current = steps.at(-1)!.status;
  if (current === o.status) return o;
  await db
    .insert(schema.orderEvents)
    .values(steps.map((s) => ({ orderId: o.id, status: s.status, at: s.at })))
    .onConflictDoNothing();
  // Only move forward, and never over a cancellation that happened in between.
  const [updated] = await db
    .update(schema.orders)
    .set({ status: current })
    .where(and(eq(schema.orders.id, o.id), sql`${schema.orders.status} <> 'CANCELLED'`))
    .returning();
  return updated ?? (await db.select().from(schema.orders).where(eq(schema.orders.id, o.id)))[0];
}

export function orderView(o: OrderRow, restaurantName: string, now = new Date()) {
  const t = timeline(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now);
  const status = o.status as OrderStatus;
  return {
    order_id: o.id,
    status,
    restaurant: { restaurant_id: o.restaurantId, name: restaurantName },
    items: o.lines.map((l) => ({ dish_id: l.dishId, name: l.name, quantity: l.quantity, line_total: l.lineTotal, ...(l.for?.length ? { for: l.for } : {}) })),
    ...(o.promoCode ? { promo: { code: o.promoCode, discount: o.discount } } : {}),
    total: o.total,
    gst_included: gstIncluded(o.total - o.deliveryFee),
    payment: { method: o.paymentMethod, label: PAYMENT_LABEL[o.paymentMethod], status: o.status === "CANCELLED" ? (o.paymentMethod === "upi" ? "refunded (simulated)" : "nothing to pay") : o.paymentMethod === "upi" ? "paid (simulated)" : "pay the rider" },
    deliver_to: o.address.line,
    placed_at: o.placedAt.toISOString(),
    eta_minutes: o.etaMinutes,
    minutes_remaining: status === "CANCELLED" ? null : minutesRemaining(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now),
    can_cancel: CANCELLABLE.includes(status),
    timeline:
      status === "CANCELLED"
        ? [
            { status: "PLACED", at: o.placedAt.toISOString(), done: true },
            { status: "CANCELLED", at: o.cancelledAt?.toISOString() ?? null, done: true },
          ]
        : t.map((s) => ({ status: s.status, at: s.at.toISOString(), done: s.reached })),
    ...(o.cancelReason ? { cancel_reason: o.cancelReason } : {}),
    ...(o.handedOverAt ? { handed_over_at: o.handedOverAt.toISOString() } : {}),
    ...(o.simSpeed > 1 ? { simulator_speed: o.simSpeed } : {}),
  };
}

async function restaurantName(id: string) {
  const [r] = await db.select({ name: schema.restaurants.name }).from(schema.restaurants).where(eq(schema.restaurants.id, id));
  return r?.name ?? id;
}

export async function trackOrder(actor: Actor, orderId?: string) {
  const o = await syncStatus(await findOrder(actor, orderId));
  return orderView(o, await restaurantName(o.restaurantId));
}

/**
 * Past orders placed between two dates (India time, inclusive), newest first: "what did I order last
 * Friday", "my orders this week". One line each, so an assistant can answer or reorder by id.
 */
export async function pastOrders(actor: Actor, range: { from?: string; to?: string; limit?: number } = {}) {
  const istDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const all = await listOrders(actor, 100);
  const within = all.filter((o) => {
    const day = istDay(new Date(o.placed_at));
    return (!range.from || day >= range.from) && (!range.to || day <= range.to);
  });
  return {
    orders: within.slice(0, range.limit ?? 10).map((o) => ({
      order_id: o.order_id,
      placed_on: istDay(new Date(o.placed_at)),
      restaurant: o.restaurant.name,
      items: o.items.map((i) => `${i.quantity} × ${i.name}`).join(", "),
      total: o.total,
      status: o.status,
    })),
    matched: within.length,
    ...(range.from || range.to ? { range: { from: range.from ?? null, to: range.to ?? null } } : {}),
  };
}

export async function cancelOrder(actor: Actor, orderId: string | undefined, reason?: string) {
  const o = await syncStatus(await findOrder(actor, orderId));
  // An assistant may cancel only orders placed through its own token; the person can cancel any.
  if (actor.delegation && o.viaTokenId !== actor.delegation.tokenId) {
    await logGuardrail(actor.id, "DELEGATION_CANCEL_OTHERS", "cancel_order", { order_id: o.id, token: actor.delegation.label });
    throw new CommerceError(
      "DELEGATION_LIMIT",
      `${actor.delegation.label} didn't place order ${o.id}, so it can't cancel it.`,
      "The person can cancel it themselves on dabba (Orders), or with the assistant that placed it.",
    );
  }
  if (o.status === "CANCELLED") {
    return { ...orderView(o, await restaurantName(o.restaurantId)), note: "This order was already cancelled." };
  }
  const now = new Date();
  // Use the simulator's view of "now", not just the stored status, so a cancel can't sneak in late.
  const live = statusAt(o.placedAt, o.prepMinutes, o.travelMinutes, o.simSpeed, now);
  if (!CANCELLABLE.includes(live)) {
    await logGuardrail(actor.id, "CANCEL_TOO_LATE", "cancel_order", { order_id: o.id, status: live });
    throw new CommerceError(
      "CANNOT_CANCEL",
      `Order ${o.id} is ${live.replaceAll("_", " ").toLowerCase()} and can no longer be cancelled.`,
      "Orders can be cancelled until the kitchen starts preparing them.",
      { status: live },
    );
  }
  const [updated] = await db
    .update(schema.orders)
    .set({ status: "CANCELLED", cancelledAt: now, cancelReason: reason?.slice(0, 200) ?? "Cancelled by the customer" })
    .where(and(eq(schema.orders.id, o.id), eq(schema.orders.userId, actor.id), sql`${schema.orders.status} in ('PLACED','ACCEPTED')`))
    .returning();
  if (!updated) throw new CommerceError("CANNOT_CANCEL", "The order moved on before it could be cancelled.");
  await db.insert(schema.orderEvents).values({ orderId: o.id, status: "CANCELLED", at: now }).onConflictDoNothing();
  return orderView(updated, await restaurantName(o.restaurantId));
}

export async function listOrders(actor: Actor, limit = 10) {
  const rows = await db
    .select()
    .from(schema.orders)
    .where(eq(schema.orders.userId, actor.id))
    .orderBy(desc(schema.orders.placedAt))
    .limit(limit);
  const out = [];
  for (const r of rows) {
    const o = await syncStatus(r);
    out.push(orderView(o, await restaurantName(o.restaurantId)));
  }
  return out;
}
