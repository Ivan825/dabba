/**
 * "Approve each order on dabba": an opt-in limit per connected assistant. Its place_order calls
 * return NEEDS_APPROVAL with a link; the person opens it signed in, sees exactly what was
 * previewed and which assistant asked, and approves or declines. Above ₹2,000 the page asks twice,
 * so an approval there also counts as the second confirmation.
 *
 * Only the person can decide: calls made through an assistant's token are refused, so an
 * assistant can never approve its own order.
 */
import { hasPasskey } from "@/lib/passkeys";
import { and, asc, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { HIGH_VALUE_THRESHOLD } from "@/lib/safety";
import { CommerceError } from "./errors";
import { logGuardrail, type Actor } from "./users";

export type ApprovalStatus = "waiting" | "approved" | "declined" | "expired" | "placed";

async function load(actor: Actor, confirmationId: string) {
  const [c] = await db
    .select()
    .from(schema.confirmations)
    .where(and(eq(schema.confirmations.id, confirmationId), eq(schema.confirmations.userId, actor.id)))
    .limit(1);
  if (!c) throw new CommerceError("NOT_FOUND", "There is no order waiting for approval at this link on your account.");
  return c;
}

const statusOf = (c: { usedAt: Date | null; approvedAt: Date | null; declinedAt: Date | null; expiresAt: Date }): ApprovalStatus =>
  c.usedAt ? "placed" : c.declinedAt ? "declined" : c.approvedAt ? "approved" : c.expiresAt.getTime() < Date.now() ? "expired" : "waiting";

/** What the approval page shows. */
export async function approvalView(actor: Actor, confirmationId: string) {
  const c = await load(actor, confirmationId);
  const [r] = await db.select({ name: schema.restaurants.name }).from(schema.restaurants).where(eq(schema.restaurants.id, c.restaurantId));
  return {
    confirmation_id: c.id,
    assistant: c.approvalRequestedBy,
    restaurant: r?.name ?? c.restaurantId,
    items: c.lines.map((l) => ({ name: l.name, quantity: l.quantity, line_total: l.lineTotal, ...(l.for?.length ? { for: l.for } : {}) })),
    total: c.total,
    deliver_to: c.address.line,
    eta_minutes: c.etaMinutes,
    expires_at: c.expiresAt.toISOString(),
    asks_twice: c.total > HIGH_VALUE_THRESHOLD,
    needs_passkey: c.total > HIGH_VALUE_THRESHOLD && (await hasPasskey(actor.id)),
    status: statusOf(c),
  };
}

/** The person's answer. `second` must be true to approve above ₹2,000 (the page's second tap). */
export async function decideApproval(actor: Actor, confirmationId: string, decision: "approve" | "decline", opts: { second?: boolean; passkeyVerified?: boolean } = {}) {
  if (actor.delegation) {
    await logGuardrail(actor.id, "ASSISTANT_SELF_APPROVAL", "approve", { token: actor.delegation.label });
    throw new CommerceError("DELEGATION_LIMIT", "An assistant can't approve orders. Only the person can, signed in on dabba.");
  }
  const c = await load(actor, confirmationId);
  const status = statusOf(c);
  if (status === "placed") throw new CommerceError("CONFIRMATION_USED", "This order was already placed.");
  if (status === "expired") throw new CommerceError("CONFIRMATION_EXPIRED", "This preview has expired.", "Ask the assistant to preview the order again.");
  if (status !== "waiting") return { status };
  if (decision === "approve" && c.total > HIGH_VALUE_THRESHOLD && !opts.second) {
    throw new CommerceError("SECOND_CONFIRMATION_REQUIRED", `This order is ₹${c.total.toLocaleString("en-IN")}, above ₹2,000. Tap again to confirm.`);
  }
  // With a passkey registered, a big order also needs a passkey tap: a signed-in session alone isn't enough.
  if (decision === "approve" && c.total > HIGH_VALUE_THRESHOLD && !opts.passkeyVerified && (await hasPasskey(actor.id))) {
    throw new CommerceError("PASSKEY_REQUIRED", `Approving ₹${c.total.toLocaleString("en-IN")} needs your passkey.`, "Approve again and use your passkey when asked.");
  }
  const now = new Date();
  await db
    .update(schema.confirmations)
    .set(decision === "approve" ? { approvedAt: now } : { declinedAt: now })
    .where(eq(schema.confirmations.id, c.id));
  return { status: decision === "approve" ? ("approved" as const) : ("declined" as const) };
}

/** Mark a preview as waiting for the person on the approval page, naming who asked. */
export async function requestPageApproval(actor: Actor, confirmationId: string) {
  await db
    .update(schema.confirmations)
    .set({ approvalRequestedBy: actor.delegation?.label ?? "An assistant" })
    .where(and(eq(schema.confirmations.id, confirmationId), eq(schema.confirmations.userId, actor.id)));
}

/**
 * Orders an assistant asked the person to approve that are still waiting, soonest to expire
 * first. Shown in the header and on Orders, so an approval is reachable on dabba itself even if
 * the assistant never passes the link on.
 */
export async function waitingApprovals(actor: Actor) {
  const rows = await db
    .select({
      id: schema.confirmations.id,
      assistant: schema.confirmations.approvalRequestedBy,
      total: schema.confirmations.total,
      expiresAt: schema.confirmations.expiresAt,
      restaurant: schema.restaurants.name,
    })
    .from(schema.confirmations)
    .innerJoin(schema.restaurants, eq(schema.confirmations.restaurantId, schema.restaurants.id))
    .where(
      and(
        eq(schema.confirmations.userId, actor.id),
        isNotNull(schema.confirmations.approvalRequestedBy),
        isNull(schema.confirmations.usedAt),
        isNull(schema.confirmations.approvedAt),
        isNull(schema.confirmations.declinedAt),
        gt(schema.confirmations.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(schema.confirmations.expiresAt))
    .limit(10);
  return rows.map((r) => ({ ...r, assistant: r.assistant ?? "An assistant" }));
}
