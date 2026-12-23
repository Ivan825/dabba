import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { GET as latest } from "@/app/api/activity/latest/route";
import { POST as reorder } from "@/app/api/orders/[id]/reorder/route";
import { GET as chats } from "@/app/api/genie/conversations/route";
import { GET as chat } from "@/app/api/genie/conversations/[id]/route";
import { GET as guardrails } from "@/app/api/guardrails/route";
import { POST as rate } from "@/app/api/orders/[id]/rate/route";
import { createApiToken } from "@/lib/auth";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("page-only endpoints refuse an assistant's token", () => {
  it("activity, order again, chat history, the guardrail log and spice ratings are for the person's own session", async () => {
    const [u] = await db.insert(schema.users).values({ email: `so-${crypto.randomUUID()}@test.local`, name: "S", diet: "veg", address: defaultAddress("Pune"), isEval: true }).returning();
    const { token } = await createApiToken(u.id, "Some assistant");
    const auth = { headers: { authorization: `Bearer ${token}` } };
    expect((await latest(new Request("http://localhost/api/activity/latest", auth), undefined as never)).status).toBe(403);
    const r = await reorder(new Request("http://localhost/api/orders/ord_x/reorder", { method: "POST", ...auth }), { params: Promise.resolve({ id: "ord_x" }) });
    expect(r.status).toBe(403);
    const id = { params: Promise.resolve({ id: "x" }) };
    expect((await chats(new Request("http://localhost/api/genie/conversations", auth), undefined as never)).status).toBe(403);
    expect((await chat(new Request("http://localhost/api/genie/conversations/x", auth), id)).status).toBe(403);
    expect((await guardrails(new Request("http://localhost/api/guardrails", auth), undefined as never)).status).toBe(403);
    expect((await rate(new Request("http://localhost/api/orders/x/rate", { method: "POST", ...auth, body: '{"spice":"too_hot"}' }), id)).status).toBe(403);
  });
});
