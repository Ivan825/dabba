import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { DELETE } from "@/app/api/genie/conversations/[id]/route";
import { deleteConversation } from "@/lib/chats";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { actorFromBearer } from "@/lib/auth";

afterAll(async () => {
  await pool.end();
});

async function personWithToken() {
  const res = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify({ diet: "veg" }) }));
  const { token } = (await res.json()) as { token: string };
  return { token, actor: (await actorFromBearer(`Bearer ${token}`))! };
}

const del = (id: string, token: string) => DELETE(new Request(`http://localhost/api/genie/conversations/${id}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } }), { params: Promise.resolve({ id }) });

describe("deleting one chat", () => {
  it("removes the chat, its messages and the 👍/👎 notes that copied it; never someone else's", async () => {
    const me = await personWithToken();
    const other = await personWithToken();
    const [mine] = await db.insert(schema.conversations).values({ userId: me.actor.id }).returning();
    const [theirs] = await db.insert(schema.conversations).values({ userId: other.actor.id }).returning();
    await db.insert(schema.conversationMessages).values({ conversationId: mine.id, seq: 0, role: "user", content: JSON.stringify({ role: "user", content: "paneer" }) });
    await db.insert(schema.replyFeedback).values({ id: `fb_${crypto.randomUUID().slice(0, 8)}`, userId: me.actor.id, conversationId: mine.id, helpful: true, asked: "paneer", reply: "Here you go", profile: { diet: "veg", allergens: [], city: "Bengaluru", budget: 500 } });

    // An assistant's token never reaches a chat (403), and nothing is deleted.
    expect((await del(mine.id, me.token)).status).toBe(403);
    expect(await db.select().from(schema.conversations).where(eq(schema.conversations.id, mine.id))).toHaveLength(1);

    // The person: someone else's chat isn't theirs to delete; their own goes, with what copied it.
    expect(await deleteConversation(me.actor.id, theirs.id)).toBe(false);
    expect(await db.select().from(schema.conversations).where(eq(schema.conversations.id, theirs.id))).toHaveLength(1);
    expect(await deleteConversation(me.actor.id, mine.id)).toBe(true);
    expect(await db.select().from(schema.conversations).where(eq(schema.conversations.id, mine.id))).toEqual([]);
    expect(await db.select().from(schema.conversationMessages).where(eq(schema.conversationMessages.conversationId, mine.id))).toEqual([]);
    expect(await db.select().from(schema.replyFeedback).where(eq(schema.replyFeedback.conversationId, mine.id))).toEqual([]);
  });
});
