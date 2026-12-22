import { afterAll, describe, expect, it } from "vitest";
import { chatItems } from "@/agent/history";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

async function conversation(pending: boolean, expiresAt: string) {
  const [u] = await db.insert(schema.users).values({ email: `h-${crypto.randomUUID()}@test.local`, name: "H", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
  const preview = { confirmation_id: "cnf_restore_me", expires_at: expiresAt, total: 272, items: [{ name: "Masala Dosa", quantity: 1, line_total: 272 }], restaurant: { name: "Dosa House" } };
  const [c] = await db
    .insert(schema.conversations)
    .values({ userId: u.id, title: "dosa please", ...(pending ? { pending: { confirmationId: "cnf_restore_me", total: 272, requiredAcks: [], yeses: 0, previewSeq: 3, awaitingYes: true } } : {}) })
    .returning();
  // Messages exactly as Genie stores them: a user turn, the context message, tool steps, the reply.
  const msgs = [
    { role: "user", content: [{ type: "text", text: "dosa please" }] },
    { role: "system", content: "context for this turn" },
    { role: "assistant", content: [{ type: "text", text: "Looking…" }, { type: "tool_use", id: "tu1", name: "preview_order", input: {} }] },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "tu1", content: JSON.stringify(preview) }] },
    { role: "assistant", content: [{ type: "text", text: "Masala Dosa, ₹272. Shall I place it?" }] },
  ];
  await db.insert(schema.conversationMessages).values(msgs.map((m, seq) => ({ conversationId: c.id, seq, role: m.role as "user" | "assistant" | "system", content: JSON.stringify(m) })));
  return { actor: (await loadActor(u.id))!, id: c.id };
}

describe("restoring a Genie conversation", () => {
  it("rebuilds messages, the tool trace and a live preview", async () => {
    const { actor, id } = await conversation(true, new Date(Date.now() + 5 * 60_000).toISOString());
    const v = await chatItems(actor, id);
    expect(v?.items.map((x) => x.kind)).toEqual(["user", "assistant", "preview"]);
    const a = v!.items[1] as Extract<NonNullable<typeof v>["items"][number], { kind: "assistant" }>;
    expect(a.text).toBe("Masala Dosa, ₹272. Shall I place it?"); // the thinking-aloud text is not the reply
    expect(a.tools.map((t) => t.name)).toEqual(["preview_order"]);
    expect(v!.items[2]).toMatchObject({ kind: "preview", live: true, yesesNeeded: 1 });
  });

  it("shows an old or expired preview without a live Yes", async () => {
    const stale = await conversation(false, new Date(Date.now() + 5 * 60_000).toISOString());
    expect((await chatItems(stale.actor, stale.id))!.items.find((x) => x.kind === "preview")).toMatchObject({ live: false });
    const expired = await conversation(true, new Date(Date.now() - 60_000).toISOString());
    expect((await chatItems(expired.actor, expired.id))!.items.find((x) => x.kind === "preview")).toMatchObject({ live: false });
  });

  it("is private to its owner", async () => {
    const { id } = await conversation(true, new Date(Date.now() + 5 * 60_000).toISOString());
    const other = await conversation(false, new Date().toISOString());
    expect(await chatItems(other.actor, id)).toBeNull();
  });
});
