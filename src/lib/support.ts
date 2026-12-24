import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { isSandboxEmail, isSandboxed, sandboxUser } from "@/lib/sandbox";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { CommerceError } from "@/lib/commerce/errors";
import { cancelOrder } from "@/lib/commerce/orders";
import { loadActor, type Actor } from "@/lib/commerce/users";
import { newId } from "@/lib/ids";

/**
 * Help requests. A customer opens one (optionally about an order) and adds messages; staff see the
 * queue, reply, close, and may cancel the order. Every staff action goes to the audit log.
 */
const clean = (s: unknown, max: number) => String(s ?? "").trim().slice(0, max);

export async function openTicket(actor: Actor, input: { subject?: string; body?: string; order_id?: string }) {
  if (actor.delegation) throw new CommerceError("DELEGATION_LIMIT", "Ask for help on dabba itself.");
  const subject = clean(input.subject, 120);
  const body = clean(input.body, 2000);
  if (!subject || !body) throw new CommerceError("INVALID_INPUT", "Say what went wrong, in a line and a few words.");
  let orderId: string | null = null;
  if (input.order_id) {
    const [o] = await db.select({ id: schema.orders.id }).from(schema.orders).where(and(eq(schema.orders.id, input.order_id), eq(schema.orders.userId, actor.id)));
    if (!o) throw new CommerceError("NOT_FOUND", "That order isn't yours.");
    orderId = o.id;
  }
  const open = await db.select({ id: schema.supportTickets.id }).from(schema.supportTickets).where(and(eq(schema.supportTickets.userId, actor.id), inArray(schema.supportTickets.status, ["open", "answered"])));
  if (open.length >= 5) throw new CommerceError("INVALID_INPUT", "You have 5 open requests; we'll answer those first.");
  const id = newId("tkt");
  await db.insert(schema.supportTickets).values({ id, userId: actor.id, orderId, subject, messages: [{ from: "customer", body, at: new Date().toISOString() }] });
  return { ticket_id: id };
}

export async function myTickets(actor: Actor) {
  return db.select().from(schema.supportTickets).where(eq(schema.supportTickets.userId, actor.id)).orderBy(desc(schema.supportTickets.updatedAt)).limit(20);
}

async function ticketFor(id: string) {
  const [t] = await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.id, id));
  if (!t) throw new CommerceError("NOT_FOUND", "No such request.");
  return t;
}

export async function customerReply(actor: Actor, id: string, body: string) {
  const t = await ticketFor(id);
  if (t.userId !== actor.id) throw new CommerceError("NOT_FOUND", "No such request.");
  if (t.status === "closed") throw new CommerceError("INVALID_INPUT", "This request is closed; open a new one.");
  const text = clean(body, 2000);
  if (!text) throw new CommerceError("INVALID_INPUT", "Write something first.");
  await db.update(schema.supportTickets).set({ status: "open", messages: [...t.messages, { from: "customer", body: text, at: new Date().toISOString() }], updatedAt: new Date() }).where(eq(schema.supportTickets.id, id));
}

// ─── Staff ──────────────────────────────────────────────────────────────────

function requireStaff(staff: Actor) {
  if (staff.role !== "staff" || staff.delegation) throw new CommerceError("FORBIDDEN", "Staff only.");
}

/** A ticket a (possibly sandboxed) staff member may work on: sandboxed staff only see sandbox people's. */
async function staffTicket(staff: Actor, id: string) {
  const t = await ticketFor(id);
  if (isSandboxed(staff)) {
    const [u] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, t.userId));
    if (!isSandboxEmail(u?.email)) throw new CommerceError("NOT_FOUND", "No such request.");
  }
  return t;
}

export async function queue(staff: Actor, status: "open" | "answered" | "closed" = "open", limit = 50) {
  requireStaff(staff);
  const rows = await db
    .select({ t: schema.supportTickets, name: schema.users.name })
    .from(schema.supportTickets)
    .innerJoin(schema.users, eq(schema.users.id, schema.supportTickets.userId))
    .where(isSandboxed(staff) ? and(eq(schema.supportTickets.status, status), sandboxUser) : eq(schema.supportTickets.status, status))
    .orderBy(status === "open" ? schema.supportTickets.updatedAt : desc(schema.supportTickets.updatedAt))
    .limit(limit);
  // Staff see a first name only, not the email or address.
  return rows.map(({ t, name }) => ({ ...t, customer: name.split(" ")[0] }));
}

export async function staffReply(staff: Actor, id: string, body: string, close = false) {
  requireStaff(staff);
  const t = await staffTicket(staff, id);
  const text = clean(body, 2000);
  if (!text) throw new CommerceError("INVALID_INPUT", "Write a reply.");
  await db
    .update(schema.supportTickets)
    .set({ status: close ? "closed" : "answered", messages: [...t.messages, { from: "staff", body: text, at: new Date().toISOString() }], updatedAt: new Date() })
    .where(eq(schema.supportTickets.id, id));
  await audit({ actorId: staff.id, actorRole: "staff", action: close ? "ticket.reply_and_close" : "ticket.reply", target: id, detail: { chars: text.length } });
}

export async function staffClose(staff: Actor, id: string) {
  requireStaff(staff);
  await staffTicket(staff, id);
  await db.update(schema.supportTickets).set({ status: "closed", updatedAt: new Date() }).where(eq(schema.supportTickets.id, id));
  await audit({ actorId: staff.id, actorRole: "staff", action: "ticket.close", target: id });
}

/** Cancel the ticket's order for the customer (only while it can still be cancelled). */
export async function staffCancelOrder(staff: Actor, id: string, reason: string) {
  requireStaff(staff);
  const t = await staffTicket(staff, id);
  if (!t.orderId) throw new CommerceError("INVALID_INPUT", "This request isn't about an order.");
  const customer = await loadActor(t.userId);
  if (!customer) throw new CommerceError("NOT_FOUND", "The customer's account is gone.");
  const why = clean(reason, 200) || "Cancelled by dabba support";
  const result = await cancelOrder(customer, t.orderId, `Support: ${why}`);
  await audit({ actorId: staff.id, actorRole: "staff", action: "order.cancel", target: t.orderId, detail: { ticket: id, reason: why, status: result.status } });
  return result;
}

/** The console's headline figures: orders and rule blocks in the last 24 hours, open requests (sandbox people only for sandboxed staff). */
export async function dayFigures(staff: Actor, now = new Date()) {
  requireStaff(staff);
  const since = new Date(now.getTime() - 86_400_000);
  const count = sql<number>`count(*)::int`;
  const sb = isSandboxed(staff);
  const [[orders], [blocks], [open]] = await Promise.all([
    db.select({ n: count }).from(schema.orders).innerJoin(schema.users, eq(schema.users.id, schema.orders.userId)).where(sb ? and(gte(schema.orders.placedAt, since), sandboxUser) : gte(schema.orders.placedAt, since)),
    db.select({ n: count }).from(schema.guardrailEvents).innerJoin(schema.users, eq(schema.users.id, schema.guardrailEvents.userId)).where(sb ? and(gte(schema.guardrailEvents.at, since), sandboxUser) : gte(schema.guardrailEvents.at, since)),
    db.select({ n: count }).from(schema.supportTickets).innerJoin(schema.users, eq(schema.users.id, schema.supportTickets.userId)).where(sb ? and(eq(schema.supportTickets.status, "open"), sandboxUser) : eq(schema.supportTickets.status, "open")),
  ]);
  return { orders, blocks, open, sandboxed: sb };
}
