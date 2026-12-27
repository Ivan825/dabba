import { afterEach, describe, expect, it, vi } from "vitest";
import { probeBackup } from "@/agent/openai-compat";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the backup model probe", () => {
  it("says not configured without a key and model", async () => {
    vi.stubEnv("LLM_FALLBACK_API_KEY", "");
    vi.stubEnv("LLM_FALLBACK_MODEL", "");
    expect(await probeBackup()).toEqual({ configured: false });
  });
  it("calls the backup directly, with a tool, and reports ok", async () => {
    vi.stubEnv("LLM_FALLBACK_API_KEY", "gsk_test");
    vi.stubEnv("LLM_FALLBACK_MODEL", "some/model");
    const fetch = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetch);
    const r = await probeBackup();
    expect(r).toMatchObject({ configured: true, model: "some/model", ok: true });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect(JSON.parse(String(init.body)).tools).toHaveLength(1);
  });
  it("never echoes the key in an error", async () => {
    vi.stubEnv("LLM_FALLBACK_API_KEY", "gsk_secret123");
    vi.stubEnv("LLM_FALLBACK_MODEL", "some/model");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("invalid key gsk_secret123", { status: 401 })));
    const r = await probeBackup();
    expect(r.ok).toBe(false);
    expect(r.error).toContain("HTTP 401");
    expect(r.error).not.toContain("gsk_secret123");
  });
});
