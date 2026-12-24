import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { resetCompatProviders } from "@/agent/openai-compat";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { runChaos } from "../../evals/chaos";

afterAll(async () => {
  await pool.end();
});

describe("orders while the database keeps dropping connections", () => {
  it("every order is whole and single, nothing half-committed, nothing unsafe, and the app recovers", async () => {
    const r = await runChaos({ people: 12, killEveryMs: 10, killShare: 0.6 });
    expect(r.violations).toEqual([]);
    expect(r.recovered).toBe(true);
    expect(r.orders).toBeLessThanOrEqual(12);
    expect(r.orders).toBeGreaterThan(0);
  }, 120_000);
});

describe("a model that stalls or talks nonsense", () => {
  let mode: "stall" | "garbage" = "stall";
  let server: Server;
  it("the turn ends on time with a code-written answer, and the chat isn't left locked", async () => {
    server = createServer((req, res) => {
      req.resume();
      if (mode === "garbage") {
        res.writeHead(200, { "content-type": "application/json" });
        return res.end("this is not json {");
      }
      // stall: never answer
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    Object.assign(process.env, { GENIE_PROVIDER: "compat", LLM_BASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, LLM_API_KEY: "k", LLM_MODEL: "m", LLM_TIMEOUT_MS: "1500", GENIE_SITE_DAILY_BUDGET_CENTS: "100000000", GENIE_DAILY_BUDGET_CENTS: "100000000" });
    const { runGenieTurn } = await import("@/agent/genie");
    const [u] = await db.insert(schema.users).values({ email: `stall-${crypto.randomUUID()}@test.local`, name: "S", diet: "veg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    for (const m of ["stall", "garbage"] as const) {
      mode = m;
      resetCompatProviders();
      const errors: string[] = [];
      const t0 = Date.now();
      const r = await runGenieTurn({ actor, userText: "paneer under 300", emit: (e) => e.type === "error" && errors.push(e.message) });
      expect(Date.now() - t0, m).toBeLessThan(10_000);
      expect(errors, m).toEqual([]);
      expect(r.text.length, m).toBeGreaterThan(20);
      const [conv] = await db.select().from(schema.conversations).where(eq(schema.conversations.id, r.conversationId));
      expect(conv.busyUntil, m).toBeNull();
    }
    server.close();
    for (const k of ["GENIE_PROVIDER", "LLM_TIMEOUT_MS"]) delete process.env[k];
  }, 60_000);
});
