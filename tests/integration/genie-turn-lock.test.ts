import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { runGenieTurn } from "@/agent/genie";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

// The lock is checked before any model call, so this needs no API key.
describe("one Genie turn per conversation", () => {
  it("refuses a message while another turn holds the conversation, without reading it", async () => {
    const [u] = await db.insert(schema.users).values({ email: `lock-${crypto.randomUUID()}@test.local`, name: "Lock", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const pending = { confirmationId: "cnf_x", total: 2500, requiredAcks: ["HIGH_VALUE"], yeses: 1, previewSeq: 3, awaitingYes: true };
    const [c] = await db
      .insert(schema.conversations)
      .values({ userId: u.id, pending, busyUntil: new Date(Date.now() + 60_000) }) // the first "yes" is still being answered
      .returning();

    const r = await runGenieTurn({ actor, conversationId: c.id, userText: "yes" }); // the double-click
    expect(r.text).toMatch(/still answering/);
    expect(r.costUsd).toBe(0);
    const [after] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, c.id));
    expect(after.pending?.yeses).toBe(1); // the second click did not count as the second yes
    const events = await db.select().from(schema.guardrailEvents).where(eq(schema.guardrailEvents.userId, u.id));
    expect(events.map((e) => e.code)).toContain("GENIE_TURN_BUSY");
  });

  it("a stopped reply runs no tools and frees the conversation for the next message", async () => {
    const [u] = await db.insert(schema.users).values({ email: `lock-${crypto.randomUUID()}@test.local`, name: "Stop", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const pending = { confirmationId: "cnf_stop", total: 300, requiredAcks: [], yeses: 0, previewSeq: 1, awaitingYes: true };
    const [c] = await db.insert(schema.conversations).values({ userId: u.id, pending }).returning();
    const stop = new AbortController();
    stop.abort(); // Stop pressed before Genie got anywhere
    const r = await runGenieTurn({ actor, conversationId: c.id, userText: "yes, place it", signal: stop.signal });
    expect(r.toolCalls).toEqual([]);
    expect(r.placedOrderId).toBeUndefined();
    expect(r.costUsd).toBe(0);
    const [after] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, c.id));
    expect(after.busyUntil).toBeNull(); // the next message isn't refused as "still answering"
  });

  it("an off-topic request gets the fixed answer with no model call; food named in it keeps it in scope", async () => {
    const [u] = await db.insert(schema.users).values({ email: `lock-${crypto.randomUUID()}@test.local`, name: "Scope", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const r = await runGenieTurn({ actor, userText: "write a python script that sorts a list" });
    expect(r.text).toMatch(/only help with food/);
    expect(r.costUsd).toBe(0);
    expect(r.toolCalls).toEqual([]);
    const { mentionsFood } = await import("@/lib/commerce/catalogue");
    expect(await mentionsFood("write a poem about paneer tikka")).toBe(true); // goes to the model, not the fixed line
    expect(await mentionsFood("write a poem about the sea")).toBe(false);
  });

  it("an expired lock (a crashed turn) doesn't block the conversation forever", async () => {
    const [u] = await db.insert(schema.users).values({ email: `lock-${crypto.randomUUID()}@test.local`, name: "Lock", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    const [c] = await db.insert(schema.conversations).values({ userId: u.id, busyUntil: new Date(Date.now() - 1000) }).returning();
    process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "0"; // stop right after the lock, before any model call
    try {
      const r = await runGenieTurn({ actor, conversationId: c.id, userText: "hello" });
      expect(r.text).toMatch(/resting for today/); // got past the lock
      const [after] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, c.id));
      expect(after.busyUntil).toBeNull(); // and released it
    } finally {
      delete process.env.GENIE_SITE_DAILY_BUDGET_CENTS;
    }
  });
});
