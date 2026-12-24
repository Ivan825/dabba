import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { audit, canonical, verifyAudit } from "@/lib/audit";
import { addToCart } from "@/lib/commerce/cart";
import { searchRestaurants } from "@/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { customerReply, openTicket, queue, staffCancelOrder, staffReply } from "@/lib/support";

afterAll(async () => {
  await pool.end();
});

async function user(role: "customer" | "staff" = "customer") {
  const [u] = await db.insert(schema.users).values({ email: `sa-${crypto.randomUUID()}@test.local`, name: role === "staff" ? "Sam Staff" : "Nia Customer", diet: "nonveg", allergens: [], allergiesConfirmed: true, address: defaultAddress("Bengaluru"), role, isEval: true }).returning();
  return (await loadActor(u.id))!;
}

describe("audit log", () => {
  it("is append-only in Postgres and its hash chain verifies", async () => {
    const seq = await audit({ actorRole: "test", action: "test.entry", target: "x", detail: { n: 1 } });
    const refused = (q: Promise<unknown>) => q.then(() => "allowed", (e: { cause?: { message?: string } }) => e.cause?.message ?? String(e));
    expect(await refused(db.execute(sql`update audit_log set action = 'tampered' where seq = ${seq}`))).toMatch(/append-only/);
    expect(await refused(db.execute(sql`delete from audit_log where seq = ${seq}`))).toMatch(/append-only/);
    expect(await refused(db.execute(sql`truncate audit_log`))).toMatch(/append-only/);
    expect(canonical({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}');
    const next = await audit({ actorRole: "test", action: "test.entry2", detail: { z: 1, a: { y: 2, b: 3 } } });
    const v = await verifyAudit(seq);
    expect(v).toMatchObject({ ok: true });
    expect(v.entries).toBeGreaterThanOrEqual(next - seq + 1);
  });
});

describe("support", () => {
  it("customers open requests about their own orders; staff reply and cancel, and each staff action is audited", async () => {
    const startSeq = (await audit({ actorRole: "test", action: "test.start" }));
    const customer = await user();
    const staff = await user("staff");
    const r = (await searchRestaurants(customer, { limit: 1, max_price: 400 })).restaurants[0];
    await addToCart(customer, { dish_id: r.top_dishes[0].dish_id });
    const order = await placeOrder(customer, { confirmation_id: (await previewOrder(customer)).confirmation_id });

    const other = await user();
    await expect(openTicket(other, { subject: "x", body: "y", order_id: order.order_id })).rejects.toThrow(/isn't yours/);
    const { ticket_id } = await openTicket(customer, { subject: "Wrong address", body: "Please cancel", order_id: order.order_id });

    await expect(queue(customer)).rejects.toThrow(/Staff only/);
    const q = await queue(staff, "open", 10_000);
    const t = q.find((x) => x.id === ticket_id)!;
    expect(t.customer).toBe("Nia");
    expect(JSON.stringify(t)).not.toContain(customer.email);

    await staffReply(staff, ticket_id, "Cancelling it now.");
    const cancelled = await staffCancelOrder(staff, ticket_id, "wrong address");
    expect(cancelled.status).toBe("CANCELLED");
    await customerReply(customer, ticket_id, "Thanks!");
    const [row] = await db.select().from(schema.supportTickets).where(eq(schema.supportTickets.id, ticket_id));
    expect(row.messages.map((m) => m.from)).toEqual(["customer", "staff", "customer"]);
    expect(row.status).toBe("open");

    const entries = await db.select().from(schema.auditLog).where(eq(schema.auditLog.actorId, staff.id));
    expect(entries.map((e) => e.action).sort()).toEqual(["order.cancel", "ticket.reply"]);
    expect((await verifyAudit(startSeq)).ok).toBe(true);
  });
});
