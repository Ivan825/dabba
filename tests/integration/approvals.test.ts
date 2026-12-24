import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { actorFromBearer, createApiToken } from "@/lib/auth";
import { approvalView, decideApproval, waitingApprovals } from "@/lib/commerce/approvals";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { CommerceError } from "@/lib/commerce/errors";
import { placeOrder, previewOrder } from "@/lib/commerce/orders";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { verifyApprovalPasskey } from "@/lib/passkeys";

afterAll(async () => {
  await pool.end();
});

/** A person with an assistant token set to "approve each order on dabba", and their own session actor. */
async function setup(approveOnWeb = true) {
  const [u] = await db
    .insert(schema.users)
    .values({ email: `ap-${crypto.randomUUID()}@test.local`, name: "Approver", diet: "nonveg", defaultBudget: 100000, address: defaultAddress("Bengaluru"), isEval: true })
    .returning();
  const { token, id } = await createApiToken(u.id, "Cursor");
  await db.update(schema.apiTokens).set({ limits: approveOnWeb ? { approveOnWeb: true } : {} }).where(eq(schema.apiTokens.id, id));
  return { assistant: (await actorFromBearer(`Bearer ${token}`))!, person: (await loadActor(u.id))! };
}

async function previewFor(actor: Awaited<ReturnType<typeof setup>>["assistant"], quantity = 1) {
  const cat = await loadCatalogue();
  const d = [...cat.dishes.values()].find((x) => {
    const r = cat.restaurants.get(x.restaurantId)!;
    return r.city === "Bengaluru" && r.isOpen && x.price >= 250 && x.allergens.length === 0;
  })!;
  await addToCart(actor, { dish_id: d.id, quantity });
  return previewOrder(actor);
}

const code = (p: Promise<unknown>) => p.then(() => "ok", (e: CommerceError) => e.code);
const fails = (p: Promise<unknown>) => p.then(() => null, (e: CommerceError) => e);

describe("approve each order on dabba", () => {
  it("holds the assistant's order until the person approves it on the web", async () => {
    const { assistant, person } = await setup();
    const p = await previewFor(assistant);
    const held = await fails(placeOrder(assistant, { confirmation_id: p.confirmation_id }));
    expect(held?.code).toBe("NEEDS_APPROVAL");
    expect(String(held?.details.approve_url)).toMatch(new RegExp(`/approve/${p.confirmation_id}$`));

    const view = await approvalView(person, p.confirmation_id);
    expect(view).toMatchObject({ assistant: "Cursor", status: "waiting", total: p.total });

    expect(await decideApproval(person, p.confirmation_id, "approve")).toEqual({ status: "approved" });
    const o = await placeOrder(assistant, { confirmation_id: p.confirmation_id });
    expect(o.status).toBe("PLACED");
    expect((await approvalView(person, p.confirmation_id)).status).toBe("placed");
  });

  it("a waiting approval is listed on dabba itself until it is decided or expires, and only for its owner", async () => {
    const { assistant, person } = await setup();
    expect(await waitingApprovals(person)).toEqual([]);
    const p = await previewFor(assistant);
    expect(await waitingApprovals(person)).toEqual([]); // a preview alone is not a request
    await code(placeOrder(assistant, { confirmation_id: p.confirmation_id })); // NEEDS_APPROVAL
    const [w] = await waitingApprovals(person);
    expect(w).toMatchObject({ id: p.confirmation_id, assistant: "Cursor", total: p.total });
    expect(await waitingApprovals((await setup()).person)).toEqual([]); // someone else sees nothing

    await decideApproval(person, p.confirmation_id, "decline");
    expect(await waitingApprovals(person)).toEqual([]);

    const q = await previewFor(assistant);
    await code(placeOrder(assistant, { confirmation_id: q.confirmation_id }));
    await db.update(schema.confirmations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.confirmations.id, q.confirmation_id));
    expect(await waitingApprovals(person)).toEqual([]); // expired ones drop off
  });

  it("a declined order can't be placed", async () => {
    const { assistant, person } = await setup();
    const p = await previewFor(assistant);
    expect(await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }))).toBe("NEEDS_APPROVAL");
    await decideApproval(person, p.confirmation_id, "decline");
    expect(await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }))).toBe("APPROVAL_DECLINED");
  });

  it("an assistant can't approve its own order, and nobody else can approve it", async () => {
    const { assistant } = await setup();
    const other = await setup();
    const p = await previewFor(assistant);
    await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }));
    expect(await code(decideApproval(assistant, p.confirmation_id, "approve"))).toBe("DELEGATION_LIMIT");
    expect(await code(decideApproval(other.person, p.confirmation_id, "approve"))).toBe("NOT_FOUND");
    expect(await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }))).toBe("NEEDS_APPROVAL");
  });

  it("above ₹2,000 the page asks twice, and that approval replaces the step-up code", async () => {
    const { assistant, person } = await setup();
    const p = await previewFor(assistant, 10);
    expect(p.total).toBeGreaterThan(2000);
    expect(await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }))).toBe("NEEDS_APPROVAL");
    expect(await code(decideApproval(person, p.confirmation_id, "approve"))).toBe("SECOND_CONFIRMATION_REQUIRED");
    await decideApproval(person, p.confirmation_id, "approve", { second: true });
    expect((await placeOrder(assistant, { confirmation_id: p.confirmation_id })).status).toBe("PLACED");
  });

  it("assistants without the setting are unchanged", async () => {
    const { assistant } = await setup(false);
    const p = await previewFor(assistant);
    expect((await placeOrder(assistant, { confirmation_id: p.confirmation_id })).status).toBe("PLACED");
  });

  it("an assistant can't flood the person: the 11th approval request in 10 minutes is refused", async () => {
    const { assistant } = await setup();
    for (let i = 0; i < 10; i++) {
      const p = await previewFor(assistant, 1);
      expect(await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }))).toBe("NEEDS_APPROVAL");
    }
    const p = await previewFor(assistant, 1);
    const e = await fails(placeOrder(assistant, { confirmation_id: p.confirmation_id }));
    expect(e?.code).toBe("DELEGATION_LIMIT");
    expect(e?.message).toMatch(/10 minutes/);
  });

  it("with a passkey registered, a big order needs a verified passkey tap, not just two taps", async () => {
    const { assistant, person } = await setup();
    const p = await previewFor(assistant, 12); // above ₹2,000
    expect(p.total).toBeGreaterThan(2000);
    expect(await code(placeOrder(assistant, { confirmation_id: p.confirmation_id }))).toBe("NEEDS_APPROVAL");
    await db.insert(schema.passkeys).values({ id: `pk_${crypto.randomUUID()}`, userId: person.id, publicKey: "AAAA", counter: 0 });
    expect((await approvalView(person, p.confirmation_id)).needs_passkey).toBe(true);
    expect(await code(decideApproval(person, p.confirmation_id, "approve", { second: true }))).toBe("PASSKEY_REQUIRED");
    // A made-up passkey answer is refused (no challenge was issued, and it wouldn't verify anyway).
    const fakeReq = new Request("http://localhost/api/approvals/x", { method: "POST" });
    expect(await verifyApprovalPasskey(person, fakeReq, p.confirmation_id, { id: "nope", rawId: "nope", type: "public-key", response: { clientDataJSON: "", authenticatorData: "", signature: "" }, clientExtensionResults: {} })).toBe(false);
    expect(await decideApproval(person, p.confirmation_id, "approve", { second: true, passkeyVerified: true })).toEqual({ status: "approved" });
  });

  it("without a passkey, a big order still takes the two taps it always did", async () => {
    const { assistant, person } = await setup();
    const p = await previewFor(assistant, 12);
    await fails(placeOrder(assistant, { confirmation_id: p.confirmation_id }));
    expect((await approvalView(person, p.confirmation_id)).needs_passkey).toBe(false);
    expect(await decideApproval(person, p.confirmation_id, "approve", { second: true })).toEqual({ status: "approved" });
  });
});

