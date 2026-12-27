import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compatComplete, resetCompatProviders } from "@/agent/openai-compat";

// Each provider answers from its own queue of canned responses; an empty queue means it is healthy.
type Canned = { status: number; headers?: Record<string, string>; body?: string };
let queue: Record<"main" | "backup", Canned[]>;
let calls: { to: "main" | "backup"; body: { max_tokens: number } }[];
const ask = () => compatComplete({ system: "s", messages: [{ role: "user", content: "hi" }], tools: [] });
const asked = () => calls.map((c) => c.to);

beforeEach(() => {
  resetCompatProviders();
  queue = { main: [], backup: [] };
  calls = [];
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], shouldAdvanceTime: true, advanceTimeDelta: 200 });
  for (const [k, v] of Object.entries({ LLM_API_KEY: "k1", LLM_MODEL: "m1", LLM_BASE_URL: "http://main.test", LLM_FALLBACK_API_KEY: "k2", LLM_FALLBACK_MODEL: "m2", LLM_FALLBACK_BASE_URL: "http://backup.test" })) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const to = url.includes("main.test") ? "main" : "backup";
    calls.push({ to, body: JSON.parse(String(init.body)) });
    const c = queue[to].shift();
    if (c) return new Response(c.body ?? "{}", { status: c.status, headers: c.headers });
    return new Response(JSON.stringify({ choices: [{ message: { content: to }, finish_reason: "stop" }] }), { status: 200 });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("failover between model providers", () => {
  it("a backup that says the request is too large (413) hands back to the main provider", async () => {
    queue.main = [{ status: 429 }];
    expect((await ask()).provider).toBe("backup");
    queue.backup = [{ status: 413 }];
    expect((await ask()).provider).toBe("primary");
    expect(asked()).toEqual(["main", "backup", "backup", "main"]);
  });

  it("a rate-limited main provider rests for the time it asked for, not 10 minutes", async () => {
    queue.main = [{ status: 429, headers: { "retry-after": "30" } }];
    await ask();
    vi.setSystemTime(Date.now() + 20_000);
    expect((await ask()).provider).toBe("backup");
    vi.setSystemTime(Date.now() + 11_000);
    expect((await ask()).provider).toBe("primary");
  });

  it("reads Gemini's retryDelay from the body, and rests a minute when nothing is said", async () => {
    queue.main = [{ status: 429, body: '{"error":{"details":[{"retryDelay": "12s"}]}}' }];
    await ask();
    vi.setSystemTime(Date.now() + 13_000);
    expect((await ask()).provider).toBe("primary");
    queue.main = [{ status: 429 }];
    await ask();
    vi.setSystemTime(Date.now() + 40_000);
    expect((await ask()).provider).toBe("backup");
    vi.setSystemTime(Date.now() + 21_000);
    expect((await ask()).provider).toBe("primary");
  });

  it("with both rate-limited, waits a short stated time once and tries again", async () => {
    queue.main = [{ status: 429, headers: { "retry-after": "40" } }];
    queue.backup = [{ status: 429, headers: { "retry-after": "3" } }];
    expect((await ask()).provider).toBe("backup");
    expect(calls.length).toBeLessThanOrEqual(4);
  });

  it("with both limited for long, fails at once so Genie can answer in code", async () => {
    queue.main = [{ status: 429, headers: { "retry-after": "40" } }];
    queue.backup = [{ status: 429, headers: { "retry-after": "50" } }];
    await expect(ask()).rejects.toMatchObject({ status: 429 });
    expect(asked()).toEqual(["main", "backup"]);
  });

  it("a main key that stops working (401) hands over to the backup", async () => {
    queue.main = [{ status: 401 }];
    expect((await ask()).provider).toBe("backup");
  });

  it("asks the backup for a shorter reply, since small plans count the reserved reply against the limit", async () => {
    queue.main = [{ status: 429 }];
    await ask();
    expect(calls.map((c) => c.body.max_tokens)).toEqual([4000, 2000]);
  });
});
