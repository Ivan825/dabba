import { afterAll, describe, expect, it } from "vitest";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { POST as mcpPost } from "@/app/mcp/route";
import { db, pool, schema } from "@/db";
import { capsFromInitialize, onlyResponses, readAnswer } from "@/lib/mcp-elicit";

afterAll(async () => {
  await pool.end();
});

type Msg = Record<string, unknown> & { id?: unknown; method?: string; result?: Record<string, unknown>; error?: unknown };
const headers = (token: string) => ({ authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" });

async function tokenFor(profile: Record<string, unknown>) {
  const r = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify(profile) }));
  return ((await r.json()) as { token: string }).token;
}

/** Read JSON-RPC messages from a JSON or SSE response; `until` lets a test stop early on a message. */
async function* messages(res: Response): AsyncGenerator<Msg> {
  if (!(res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const body = await res.json();
    for (const m of Array.isArray(body) ? body : [body]) yield m;
    return;
  }
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const event = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const data = event.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
      if (data) yield JSON.parse(data);
    }
  }
}

let nextId = 1;
const post = (token: string, body: unknown) => mcpPost(new Request("http://localhost/mcp", { method: "POST", headers: headers(token), body: JSON.stringify(body) }));
async function call(token: string, name: string, args: Record<string, unknown> = {}) {
  const id = nextId++;
  for await (const m of messages(await post(token, { jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } }))) if (m.id === id) return m;
  throw new Error("no response");
}
const data = (m: Msg) => JSON.parse(((m.result as { content: { text: string }[] }).content[0]).text);

async function initialise(token: string, capabilities: Record<string, unknown>) {
  const res = await post(token, { jsonrpc: "2.0", id: nextId++, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities, clientInfo: { name: "test-client", version: "1" } } });
  for await (const _ of messages(res)) void _;
}

async function bigCart(token: string) {
  const s = data(await call(token, "search_restaurants", { query: "paneer", limit: 1 }));
  await call(token, "add_to_cart", { dish_id: s.restaurants[0].top_dishes[0].dish_id, quantity: 10 });
  const p = data(await call(token, "preview_order"));
  expect(p.total).toBeGreaterThan(2000);
  return p;
}

/** Call place_order and answer the form with `reply` (or not at all). Returns the tool result and the form we saw. */
async function placeAnswering(token: string, confirmationId: string, reply: ((id: string) => unknown) | null, replyToken = token) {
  const id = nextId++;
  const res = await post(token, { jsonrpc: "2.0", id, method: "tools/call", params: { name: "place_order", arguments: { confirmation_id: confirmationId } } });
  let form: Msg | undefined;
  for await (const m of messages(res)) {
    if (m.method === "elicitation/create") {
      form = m;
      if (reply) expect((await post(replyToken, reply(String(m.id)))).status).toBe(202);
    }
    if (m.id === id) return { result: m, form };
  }
  throw new Error("stream ended without a result");
}

const accept = (confirm: boolean) => (id: string) => ({ jsonrpc: "2.0", id, result: { action: "accept", content: { confirm } } });

describe("MCP elicitation for the ₹2,000 second confirmation", () => {
  it("reads client capabilities and reply-only bodies", () => {
    expect(capsFromInitialize({ method: "initialize", params: { capabilities: { elicitation: {} } } })?.elicitationForm).toBe(true);
    expect(capsFromInitialize({ method: "initialize", params: { capabilities: { elicitation: { form: {} } } } })?.elicitationForm).toBe(true);
    expect(capsFromInitialize({ method: "initialize", params: { capabilities: { elicitation: { url: {} } } } })?.elicitationForm).toBe(false);
    expect(capsFromInitialize({ method: "initialize", params: { capabilities: {} } })?.elicitationForm).toBe(false);
    expect(onlyResponses({ jsonrpc: "2.0", id: "x", result: {} })).toHaveLength(1);
    expect(onlyResponses({ jsonrpc: "2.0", id: 1, method: "tools/list" })).toBeNull();
    expect(readAnswer({ result: { action: "accept", content: { confirm: "yes" } } }).confirmed).toBe(false);
  });

  it("asks the person in the client and places only on their explicit yes", async () => {
    const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
    await initialise(token, { elicitation: { form: {} } });
    const p = await bigCart(token);
    const { result, form } = await placeAnswering(token, p.confirmation_id, accept(true));
    expect(form?.params).toMatchObject({ mode: "form", requestedSchema: { required: ["confirm"] } });
    expect(String((form?.params as { message: string }).message)).toMatch(/above ₹2,000/);
    expect(result.result?.isError).toBeFalsy();
    expect(data(result)).toMatchObject({ status: "PLACED", second_confirmation: expect.stringMatching(/person/) });
  });

  it("falls back to the two-call step-up when the person declines or answers no", async () => {
    for (const reply of [(id: string) => ({ jsonrpc: "2.0", id, result: { action: "decline" } }), accept(false)]) {
      const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
      await initialise(token, { elicitation: {} });
      const p = await bigCart(token);
      const { result } = await placeAnswering(token, p.confirmation_id, reply);
      expect(result.result?.isError).toBe(true);
      const err = data(result);
      expect(err.error).toBe("SECOND_CONFIRMATION_REQUIRED");
      expect(err.message).toMatch(/Asked in your client: declined/);
      expect(err.step_up_code).toBeTruthy(); // the ordinary second call still works
      const placed = data(await call(token, "place_order", { confirmation_id: p.confirmation_id, step_up_code: err.step_up_code }));
      expect(placed.status).toBe("PLACED");
    }
  });

  it("ignores an answer sent with someone else's token, and times out closed", async () => {
    process.env.MCP_ELICIT_TIMEOUT_MS = "1500";
    try {
      const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
      const stranger = await tokenFor({ diet: "veg", city: "Pune" });
      await initialise(token, { elicitation: {} });
      const p = await bigCart(token);
      const { result } = await placeAnswering(token, p.confirmation_id, accept(true), stranger);
      expect(data(result).error).toBe("SECOND_CONFIRMATION_REQUIRED");
      expect(data(result).message).toMatch(/timeout/);
      expect(await db.select().from(schema.orders).where((await import("drizzle-orm")).eq(schema.orders.confirmationId, p.confirmation_id))).toHaveLength(0);
    } finally {
      delete process.env.MCP_ELICIT_TIMEOUT_MS;
    }
  });

  it("leaves clients without elicitation on plain JSON and the two-call path", async () => {
    const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
    await initialise(token, {});
    const p = await bigCart(token);
    const res = await post(token, { jsonrpc: "2.0", id: 999, method: "tools/call", params: { name: "place_order", arguments: { confirmation_id: p.confirmation_id } } });
    expect(res.headers.get("content-type")).toContain("application/json");
    const [m] = [await res.json()];
    expect(data(m).error).toBe("SECOND_CONFIRMATION_REQUIRED");
  });
});

describe("MCP URL elicitation: approve on dabba's own page", () => {
  async function personFor(token: string) {
    const { actorFromBearer } = await import("@/lib/auth");
    const { loadActor } = await import("@/lib/commerce/users");
    const a = (await actorFromBearer(`Bearer ${token}`))!;
    return (await loadActor(a.id))!;
  }
  /** place_order; when the page link arrives, run `then(url, id)`. */
  async function placeWithPage(token: string, confirmationId: string, then: (url: string, id: string) => Promise<void>) {
    const id = nextId++;
    const res = await post(token, { jsonrpc: "2.0", id, method: "tools/call", params: { name: "place_order", arguments: { confirmation_id: confirmationId } } });
    let link: Msg | undefined;
    for await (const m of messages(res)) {
      if (m.method === "elicitation/create") {
        link = m;
        const p = m.params as { mode: string; url: string };
        await then(p.url, String(m.id));
      }
      if (m.id === id) return { result: m, link };
    }
    throw new Error("stream ended without a result");
  }

  it("sends the person to the approval page and places only after they approve there", async () => {
    const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
    await initialise(token, { elicitation: { url: {} } });
    const p = await bigCart(token);
    const person = await personFor(token);
    const { decideApproval } = await import("@/lib/commerce/approvals");
    const { result, link } = await placeWithPage(token, p.confirmation_id, async (url, eid) => {
      expect(url).toMatch(new RegExp(`/approve/${p.confirmation_id}$`));
      await post(token, { jsonrpc: "2.0", id: eid, result: { action: "accept" } }); // the page was opened
      await decideApproval(person, p.confirmation_id, "approve", { second: true }); // the person approves on it
    });
    expect((link?.params as { mode: string }).mode).toBe("url");
    expect(data(result)).toMatchObject({ status: "PLACED", second_confirmation: expect.stringMatching(/approval page/) });
  });

  it("never treats the client's accept as approval: nothing is placed without the page", async () => {
    process.env.MCP_ELICIT_URL_TIMEOUT_MS = "1500";
    try {
      const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
      await initialise(token, { elicitation: { url: {} } });
      const p = await bigCart(token);
      const { result } = await placeWithPage(token, p.confirmation_id, async (_url, eid) => {
        await post(token, { jsonrpc: "2.0", id: eid, result: { action: "accept" } });
      });
      expect(data(result).error).toBe("SECOND_CONFIRMATION_REQUIRED");
      expect(data(result).message).toMatch(/Approval page: timeout/);
    } finally {
      delete process.env.MCP_ELICIT_URL_TIMEOUT_MS;
    }
  });

  it("stops at once when the person declines", async () => {
    const token = await tokenFor({ diet: "veg", city: "Pune", budget: 5000 });
    await initialise(token, { elicitation: { url: {} } });
    const p = await bigCart(token);
    const started = Date.now();
    const { result } = await placeWithPage(token, p.confirmation_id, async (_url, eid) => {
      await post(token, { jsonrpc: "2.0", id: eid, result: { action: "decline" } });
    });
    expect(data(result).message).toMatch(/Approval page: declined/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
