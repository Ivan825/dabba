import { and, asc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { newId } from "@/lib/ids";
import { HIGH_VALUE_THRESHOLD } from "@/lib/safety";
import { loadCatalogue, servingNow } from "./catalogue";
import { lineViolations, priceLines, totals } from "./cart";
import { CommerceError } from "./errors";
import { checkPlannedMeal, placePlannedMeal } from "./orders";
import { loadActor, logGuardrail, type Actor } from "./users";

/**
 * Meals booked ahead. A plan is "these dishes, once on a date or every chosen weekday, at a time".
 * Each occurrence is a run, placed `leadMinutes` before the delivery time:
 *  - "auto" places it by itself, only if every check still passes (open, same city, diet and
 *    allergies as they are now, spend caps) and the total is within the plan's own cap;
 *  - "ask", or any automatic one that a check stopped, waits as "needs you" for one tap.
 * Running the processor twice never orders twice: runs are claimed with a row lock and the order
 * and its run are written in one transaction.
 */

type Plan = typeof schema.mealPlans.$inferSelect;
type Run = typeof schema.mealRuns.$inferSelect;

const IST_MS = 5.5 * 3600_000;
const HORIZON_DAYS = 7;
/** A run whose delivery time passed this long ago without being placed is marked missed. */
const MISSED_AFTER_MS = 15 * 60_000;
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "YYYY-MM-DD" of a moment, in IST. */
export const istDate = (d: Date) => new Date(d.getTime() + IST_MS).toISOString().slice(0, 10);
/** The instant of an IST date and "HH:MM". */
export const istInstant = (date: string, hhmm: string) => new Date(Date.parse(`${date}T${hhmm}:00Z`) - IST_MS);
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** When a plan delivers, in words: "Once on Fri 25 Dec, 13:00" or "Every Mon, Wed, Fri at 13:00". */
export function describeSchedule(p: Pick<Plan, "onDate" | "days" | "deliverAt">) {
  if (p.onDate) {
    const d = new Date(`${p.onDate}T00:00:00Z`);
    return `Once on ${DAY_NAMES[d.getUTCDay()]} ${d.getUTCDate()} ${d.toLocaleString("en-IN", { month: "short", timeZone: "UTC" })}, ${p.deliverAt}`;
  }
  const days = [...p.days].sort();
  const label = days.length === 7 ? "Every day" : days.join(",") === "1,2,3,4,5" ? "Every weekday" : `Every ${days.map((d) => DAY_NAMES[d]).join(", ")}`;
  return `${label} at ${p.deliverAt}`;
}

/** The delivery instants of a plan from `from` for the next HORIZON_DAYS days. */
export function occurrences(p: Pick<Plan, "onDate" | "days" | "deliverAt">, from: Date): Date[] {
  const today = istDate(from);
  const out: Date[] = [];
  for (let i = 0; i <= HORIZON_DAYS; i++) {
    const date = addDays(today, i);
    if (p.onDate ? p.onDate !== date : !p.days.includes(weekday(date))) continue;
    const at = istInstant(date, p.deliverAt);
    if (at.getTime() > from.getTime()) out.push(at);
  }
  return out;
}

export type NewPlan = {
  source: { order_id: string } | { cart: true };
  name?: string;
  time: string;
  on_date?: string;
  days?: number[];
  mode: "auto" | "ask";
  max_total?: number;
};

/** Make a plan from a past order or the current cart. Only the person can (routes use withPerson). */
export async function createPlan(actor: Actor, input: NewPlan, now = new Date()) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time ?? "")) throw new CommerceError("INVALID_INPUT", "time must be HH:MM (24-hour, IST).");
  if (input.mode !== "auto" && input.mode !== "ask") throw new CommerceError("INVALID_INPUT", 'mode must be "auto" or "ask".');
  const days = [...new Set(input.days ?? [])].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (input.on_date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.on_date)) throw new CommerceError("INVALID_INPUT", "on_date must be YYYY-MM-DD.");
    if (istInstant(input.on_date, input.time).getTime() <= now.getTime()) throw new CommerceError("INVALID_INPUT", "That time has already passed.");
    if (input.on_date > addDays(istDate(now), 60)) throw new CommerceError("INVALID_INPUT", "Meals can be booked up to 60 days ahead.");
  } else if (!days.length) {
    throw new CommerceError("INVALID_INPUT", "Pick a date, or at least one weekday to repeat on.");
  }

  // The dishes: from an order of the person's, or the cart as it is now.
  let restaurantId: string;
  let items: { dishId: string; quantity: number }[];
  if ("order_id" in input.source) {
    const [o] = await db
      .select()
      .from(schema.orders)
      .where(and(eq(schema.orders.id, input.source.order_id), eq(schema.orders.userId, actor.id)));
    if (!o) throw new CommerceError("NOT_FOUND", "That order isn't one of yours.");
    restaurantId = o.restaurantId;
    items = o.lines.map((l) => ({ dishId: l.dishId, quantity: l.quantity }));
  } else {
    const rows = await db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, actor.id));
    const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, actor.id));
    if (!rows.length || !cart?.restaurantId) throw new CommerceError("CART_EMPTY", "The cart is empty.", "Add dishes first, or repeat a past order.");
    restaurantId = cart.restaurantId;
    items = rows.map((r) => ({ dishId: r.dishId, quantity: r.quantity }));
  }

  // The same checks as an order, now: what can't be ordered today can't be planned either.
  const cat = await loadCatalogue();
  const restaurant = cat.restaurants.get(restaurantId);
  if (!restaurant) throw new CommerceError("NOT_FOUND", "That restaurant no longer exists.");
  if (restaurant.city !== actor.address.city) throw new CommerceError("OUT_OF_AREA", `${restaurant.name} is in ${restaurant.city}; your address is in ${actor.address.city}.`);
  const lines = priceLines(items, cat.dishes);
  for (const l of lines) {
    const v = lineViolations(actor, {}, l.dish);
    if (v.length) throw new CommerceError("DISH_UNSAFE", v.map((x) => x.message).join(" "), `Plan it without ${l.name}.`);
  }
  const t = totals(lines, restaurant, actor.address);
  if (t.total > HIGH_VALUE_THRESHOLD) {
    throw new CommerceError("MEAL_PLAN_HELD", `This meal is ${`₹${t.total.toLocaleString("en-IN")}`}; meals above ₹2,000 are confirmed twice, so they can't be booked ahead.`);
  }
  // The cap for an automatic order: what the person allowed, at least today's total, at most ₹2,000.
  const maxTotal = Math.min(HIGH_VALUE_THRESHOLD, Math.max(t.total, Math.round(input.max_total ?? t.total * 1.1)));
  const id = newId("mp");
  const name = (input.name?.trim() || `${lines.map((l) => (l.quantity > 1 ? `${l.quantity} × ` : "") + l.name.replace(/\s*\([^)]*\)\s*$/, "")).join(", ")}`).slice(0, 80);
  const [plan] = await db
    .insert(schema.mealPlans)
    .values({
      id,
      userId: actor.id,
      name,
      restaurantId,
      items,
      deliverAt: input.time,
      onDate: input.on_date ?? null,
      days: input.on_date ? [] : days,
      mode: input.mode,
      maxTotal,
      leadMinutes: Math.max(20, t.etaMinutes),
    })
    .returning();
  await ensureRuns([plan], now);
  // Listed opening hours that don't cover the time are worth saying (orders still check is_open).
  const warning = servingNow(restaurant.openHours, istInstant(istDate(now), input.time))
    ? undefined
    : `${restaurant.name} lists its hours as ${restaurant.openHours}, which may not cover ${input.time}. If it's closed then, the meal waits for you instead of ordering.`;
  return { plan: planView(plan, restaurant.name, t.total), ...(warning ? { warning } : {}) };
}

function planView(p: Plan, restaurant: string, totalNow?: number) {
  return {
    id: p.id,
    name: p.name,
    restaurant,
    schedule: describeSchedule(p),
    deliver_at: p.deliverAt,
    on_date: p.onDate,
    days: p.days,
    mode: p.mode,
    max_total: p.maxTotal,
    lead_minutes: p.leadMinutes,
    paused: p.paused,
    ...(totalNow != null ? { total_now: totalNow } : {}),
  };
}

/** Create the run rows for each plan's occurrences in the coming week (idempotent). */
async function ensureRuns(plans: Plan[], now: Date) {
  const rows = plans
    .filter((p) => !p.paused)
    .flatMap((p) =>
      occurrences(p, now)
        // A repeat whose ordering time already passed (just planned, or resumed) starts next time
        // instead of ordering late; a one-off booking still goes ahead, as late as it can.
        .filter((at) => p.onDate || at.getTime() - p.leadMinutes * 60_000 >= now.getTime() - 2 * 60_000)
        .map((at) => ({ id: newId("mr"), planId: p.id, userId: p.userId, deliverAt: at, dueAt: new Date(at.getTime() - p.leadMinutes * 60_000) })),
    );
  if (rows.length) await db.insert(schema.mealRuns).values(rows).onConflictDoNothing();
}

/**
 * Place what is due. Called every few minutes by a scheduled job, and when the person opens the
 * plan page. Safe to call any time, by anyone: it only acts on runs whose time has come, and a run
 * can be claimed once.
 */
export async function processDueRuns(now = new Date(), userId?: string) {
  const plans = await db
    .select()
    .from(schema.mealPlans)
    .where(userId ? and(eq(schema.mealPlans.userId, userId), eq(schema.mealPlans.paused, false)) : eq(schema.mealPlans.paused, false));
  await ensureRuns(plans, now);

  // Runs left "placing" by a crash were not placed (the order and run commit together): hand them to the person.
  await db
    .update(schema.mealRuns)
    .set({ status: "needs_you", reason: "Interrupted before ordering. Tap Order now to place it.", updatedAt: now })
    .where(and(eq(schema.mealRuns.status, "placing"), lte(schema.mealRuns.updatedAt, new Date(now.getTime() - 5 * 60_000)), ...(userId ? [eq(schema.mealRuns.userId, userId)] : [])));
  // Too late to deliver on time.
  await db
    .update(schema.mealRuns)
    .set({ status: "missed", reason: "Its delivery time passed before it could be ordered.", updatedAt: now })
    .where(
      and(
        inArray(schema.mealRuns.status, ["scheduled", "needs_you"]),
        lte(schema.mealRuns.deliverAt, new Date(now.getTime() - MISSED_AFTER_MS)),
        ...(userId ? [eq(schema.mealRuns.userId, userId)] : []),
      ),
    );

  // Claim what is due, once.
  const claimed = (await db.execute(sql`
    update meal_runs set status = 'placing', updated_at = ${now.toISOString()}
    where id in (
      select id from meal_runs
      where status = 'scheduled' and due_at <= ${now.toISOString()} ${userId ? sql`and user_id = ${userId}` : sql``}
      order by due_at limit 50
      for update skip locked
    )
    returning id, plan_id, user_id
  `)) as unknown as { rows: { id: string; plan_id: string; user_id: string }[] };

  const results: { run: string; status: Run["status"]; order_id?: string; reason?: string }[] = [];
  for (const c of claimed.rows) {
    const [plan] = await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.id, c.plan_id));
    const actor = await loadActor(c.user_id);
    const hold = async (reason: string) => {
      await db.update(schema.mealRuns).set({ status: "needs_you", reason, updatedAt: now }).where(eq(schema.mealRuns.id, c.id));
      results.push({ run: c.id, status: "needs_you", reason });
    };
    if (!plan || !actor) {
      await hold("The plan or account changed. Check it before ordering.");
      continue;
    }
    if (plan.mode === "ask") {
      await hold("Waiting for your tap.");
      continue;
    }
    try {
      const placed = await placePlannedMeal(actor, plan, c.id, { byPerson: false });
      results.push({ run: c.id, status: "placed", order_id: placed.order_id });
    } catch (e) {
      const reason = e instanceof CommerceError ? e.message : "Something went wrong while ordering.";
      await logGuardrail(actor.id, "MEAL_PLAN_HELD", "meal_plan", { plan_id: plan.id, run_id: c.id, reason });
      await hold(`Held, not ordered: ${reason}`);
    }
  }
  return { processed: results.length, results };
}

/** The person's plans and their runs from yesterday to a week ahead, after processing what is due. */
export async function listPlans(actor: Actor, now = new Date()) {
  await processDueRuns(now, actor.id);
  const plans = await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.userId, actor.id)).orderBy(asc(schema.mealPlans.createdAt));
  const cat = await loadCatalogue();
  const runs = await db
    .select()
    .from(schema.mealRuns)
    .where(and(eq(schema.mealRuns.userId, actor.id), gte(schema.mealRuns.deliverAt, new Date(now.getTime() - 86400_000)), lte(schema.mealRuns.deliverAt, new Date(now.getTime() + (HORIZON_DAYS + 1) * 86400_000))))
    .orderBy(asc(schema.mealRuns.deliverAt));
  const byId = new Map(plans.map((p) => [p.id, p]));
  const viewRuns = await Promise.all(
    runs.map(async (r) => {
      const p = byId.get(r.planId)!;
      // For a meal waiting on the person, what it costs now and whether it can go through.
      let now_total: number | undefined;
      let blocked: string | undefined;
      if (r.status === "needs_you") {
        try {
          now_total = (await checkPlannedMeal(actor, p)).t.total;
        } catch (e) {
          blocked = e instanceof CommerceError ? e.message : "It can't be ordered right now.";
        }
      }
      return {
        id: r.id,
        plan_id: r.planId,
        name: p.name,
        restaurant: cat.restaurants.get(p.restaurantId)?.name ?? "",
        deliver_at: r.deliverAt.toISOString(),
        due_at: r.dueAt.toISOString(),
        status: r.status,
        mode: p.mode,
        ...(r.orderId ? { order_id: r.orderId } : {}),
        ...(r.reason ? { reason: r.reason } : {}),
        ...(now_total != null ? { now_total } : {}),
        ...(blocked ? { blocked } : {}),
      };
    }),
  );
  const totalsNow = new Map<string, number>();
  for (const p of plans) {
    try {
      const restaurant = cat.restaurants.get(p.restaurantId);
      totalsNow.set(p.id, totals(priceLines(p.items, cat.dishes), restaurant ?? null, actor.address).total);
    } catch {
      /* a dish left the menu: no current total */
    }
  }
  return {
    plans: plans.map((p) => planView(p, cat.restaurants.get(p.restaurantId)?.name ?? "", totalsNow.get(p.id))),
    runs: viewRuns,
  };
}

async function ownRun(actor: Actor, runId: string) {
  const [r] = await db
    .select()
    .from(schema.mealRuns)
    .where(and(eq(schema.mealRuns.id, runId), eq(schema.mealRuns.userId, actor.id)));
  if (!r) throw new CommerceError("NOT_FOUND", "That meal isn't one of yours.");
  return r;
}

/** The person orders a planned meal now (it was waiting for them, or is coming up), or skips it. */
export async function actOnRun(actor: Actor, runId: string, action: "order_now" | "skip", now = new Date()) {
  const r = await ownRun(actor, runId);
  if (action === "skip") {
    if (!["scheduled", "needs_you"].includes(r.status)) throw new CommerceError("INVALID_INPUT", `This meal is ${r.status.replace("_", " ")}; there's nothing to skip.`);
    await db.update(schema.mealRuns).set({ status: "skipped", reason: "Skipped by you.", updatedAt: now }).where(eq(schema.mealRuns.id, r.id));
    return { run: r.id, status: "skipped" as const };
  }
  if (!["scheduled", "needs_you"].includes(r.status)) throw new CommerceError("INVALID_INPUT", `This meal is ${r.status.replace("_", " ")}.`);
  const [plan] = await db.select().from(schema.mealPlans).where(eq(schema.mealPlans.id, r.planId));
  try {
    const placed = await placePlannedMeal(actor, plan, r.id, { byPerson: true });
    return { run: r.id, status: "placed" as const, ...placed };
  } catch (e) {
    if (e instanceof CommerceError) {
      await db.update(schema.mealRuns).set({ status: "needs_you", reason: `Not ordered: ${e.message}`, updatedAt: now }).where(eq(schema.mealRuns.id, r.id));
    }
    throw e;
  }
}

export async function setPlanPaused(actor: Actor, planId: string, paused: boolean, now = new Date()) {
  const [p] = await db
    .update(schema.mealPlans)
    .set({ paused })
    .where(and(eq(schema.mealPlans.id, planId), eq(schema.mealPlans.userId, actor.id)))
    .returning();
  if (!p) throw new CommerceError("NOT_FOUND", "That plan isn't one of yours.");
  // Pausing drops the meals not yet ordered; resuming schedules the coming week again.
  if (paused) {
    await db
      .delete(schema.mealRuns)
      .where(and(eq(schema.mealRuns.planId, p.id), inArray(schema.mealRuns.status, ["scheduled", "needs_you"])));
  } else await ensureRuns([p], now);
  return { id: p.id, paused: p.paused };
}

export async function deletePlan(actor: Actor, planId: string) {
  const [p] = await db
    .delete(schema.mealPlans)
    .where(and(eq(schema.mealPlans.id, planId), eq(schema.mealPlans.userId, actor.id)))
    .returning();
  if (!p) throw new CommerceError("NOT_FOUND", "That plan isn't one of yours.");
  return { id: p.id, deleted: true };
}
