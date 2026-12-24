import { and, eq, gt, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { isSandboxEmail } from "@/lib/sandbox";
import { CommerceError } from "./errors";

/**
 * Dishes a restaurant has run out of. Adding to a cart, previewing and placing read the database
 * directly every time (the final word); search and menus use a copy at most 15 seconds old.
 * Marks made by the public demo's sandboxed partner are seen only by sandbox shoppers (demo,
 * guest and eval accounts); real sign-ups never see them.
 */
const g = globalThis as unknown as { soldOut?: { at: number; real: Set<string>; all: Set<string> } };
const FRESH_MS = 15_000;

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0] | typeof db;

/** Who is looking: a sandbox shopper also sees the sandbox partner's marks. */
export const sandboxViewer = (viewer?: { email?: string } | null) => isSandboxEmail(viewer?.email);

export async function soldOutIds(viewerSandbox = false, force = false): Promise<Set<string>> {
  if (force || !g.soldOut || Date.now() - g.soldOut.at >= FRESH_MS) {
    const rows = await db.select({ id: schema.soldOut.dishId, sandbox: schema.soldOut.sandbox }).from(schema.soldOut).where(gt(schema.soldOut.until, new Date()));
    g.soldOut = { at: Date.now(), real: new Set(rows.filter((r) => !r.sandbox).map((r) => r.id)), all: new Set(rows.map((r) => r.id)) };
  }
  return viewerSandbox ? g.soldOut.all : g.soldOut.real;
}

/** Throws SOLD_OUT naming the first dish that is sold out right now, for this viewer. */
export async function assertInStock(dishes: { id: string; name: string }[], tx: Tx = db, viewerSandbox = false) {
  if (!dishes.length) return;
  const rows = await tx
    .select({ id: schema.soldOut.dishId })
    .from(schema.soldOut)
    .where(
      and(
        inArray(schema.soldOut.dishId, dishes.map((d) => d.id)),
        gt(schema.soldOut.until, new Date()),
        viewerSandbox ? undefined : eq(schema.soldOut.sandbox, false),
      ),
    );
  const out = dishes.find((d) => rows.some((r) => r.id === d.id));
  if (out) throw new CommerceError("SOLD_OUT", `${out.name} is sold out right now.`, "Pick another dish, or remove it and preview again.");
}

/** End of today in IST, when a sold-out mark lapses unless given a time. */
export function endOfDayIST(now = new Date()) {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  ist.setUTCHours(23, 59, 59, 0);
  return new Date(ist.getTime() - 5.5 * 3_600_000);
}

export async function setSoldOut(restaurantId: string, dishId: string, soldOut: boolean, byUserId: string | null, opts: { sandbox?: boolean; until?: Date } = {}) {
  const sandbox = !!opts.sandbox;
  const until = opts.until ?? endOfDayIST();
  const [d] = await db.select({ id: schema.dishes.id, r: schema.dishes.restaurantId, name: schema.dishes.name }).from(schema.dishes).where(eq(schema.dishes.id, dishId.trim().toUpperCase()));
  if (!d || d.r !== restaurantId) throw new CommerceError("NOT_FOUND", "That dish isn't on your menu.");
  if (soldOut)
    await db
      .insert(schema.soldOut)
      .values({ dishId: d.id, sandbox, restaurantId, until, byUserId })
      .onConflictDoUpdate({ target: [schema.soldOut.dishId, schema.soldOut.sandbox], set: { until, byUserId, at: new Date() } });
  else await db.delete(schema.soldOut).where(and(eq(schema.soldOut.dishId, d.id), eq(schema.soldOut.sandbox, sandbox)));
  g.soldOut = undefined;
  return { dish_id: d.id, name: d.name, sold_out: soldOut, ...(soldOut ? { until: until.toISOString() } : {}), ...(sandbox ? { seen_by: "demo, guest and eval accounts only" } : {}) };
}

