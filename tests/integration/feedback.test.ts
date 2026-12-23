import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { POST as feedbackRoute } from "@/app/api/genie/feedback/route";
import { db, pool, schema } from "@/db";
import { createApiToken } from "@/lib/auth";
import { feedbackStats, recordFeedback } from "@/lib/commerce/feedback";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

async function person(isEval: boolean, allergens: string[] = ["peanut"]) {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `fb-${crypto.randomUUID()}@test.local`, name: "F", diet: "veg", allergens, address: defaultAddress("Pune"), isEval })
    .returning();
  return (await loadActor(u.id))!;
}

describe("👍/👎 on Genie's replies", () => {
  it("keeps the message, reply, tools and the person's rules at the time; drops someone else's conversation id", async () => {
    const a = await person(true);
    const b = await person(true);
    const [theirs] = await db.insert(schema.conversations).values({ userId: b.id }).returning();
    const [mine] = await db.insert(schema.conversations).values({ userId: a.id }).returning();
    await recordFeedback(a, { helpful: false, note: "it added a dish I didn't ask for", asked: "veg momos", reply: "Added Veg Manchurian.", tools: ["search_restaurants", "add_to_cart"], conversation_id: theirs.id });
    await recordFeedback(a, { helpful: true, asked: "dosa", reply: "Masala Dosa, ₹272.", conversation_id: mine.id });
    const rows = await db.select().from(schema.replyFeedback).where(eq(schema.replyFeedback.userId, a.id));
    const down = rows.find((r) => !r.helpful)!;
    expect(down).toMatchObject({ conversationId: null, note: "it added a dish I didn't ask for", asked: "veg momos", tools: ["search_restaurants", "add_to_cart"] });
    expect(down.profile).toMatchObject({ diet: "veg", allergens: ["peanut"], city: "Pune" });
    expect(rows.find((r) => r.helpful)!.conversationId).toBe(mine.id);
  });

  it("refuses a rating without the reply, and an assistant's token", async () => {
    const a = await person(true);
    await expect(recordFeedback(a, { helpful: true, asked: "", reply: "x" })).rejects.toThrow(/required/);
    const { token } = await createApiToken(a.id, "Some assistant");
    const r = await feedbackRoute(new Request("http://x/api/genie/feedback", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ helpful: true, asked: "a", reply: "b" }) }), undefined as never);
    expect(r.status).toBe(403);
  });

  it("stats count real people only, and name what ran in the unhelpful turns", async () => {
    const before = await feedbackStats();
    const real = await person(false, []);
    await recordFeedback(real, { helpful: false, asked: "a", reply: "b", tools: ["add_to_cart (asks first)"] });
    await recordFeedback(real, { helpful: true, asked: "c", reply: "d" });
    await recordFeedback(await person(true), { helpful: false, asked: "e", reply: "f" });
    const after = await feedbackStats();
    expect(after.ratings - before.ratings).toBe(2);
    expect(after.helpful - before.helpful).toBe(1);
    expect(after.in_unhelpful_turns.some((x) => x.tool === "add_to_cart (asks first)")).toBe(true);
    await db.delete(schema.users).where(eq(schema.users.id, real.id));
  });
});
