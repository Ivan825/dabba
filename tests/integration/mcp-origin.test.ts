import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { OPTIONS as mcpOptions, POST as mcpPost } from "@/app/mcp/route";
import { allowedOrigins, originAllowed } from "@/lib/origin";

afterAll(async () => {
  await pool.end();
});

describe("which browser origins may call /mcp", () => {
  const own = ["https://dabba-lake.vercel.app"];
  it.each([
    [null, true], // CLI, desktop and server-side clients send no Origin
    ["https://dabba-lake.vercel.app", true],
    ["http://localhost:6274", true], // MCP Inspector on the person's machine
    ["http://127.0.0.1:5173", true],
    ["http://[::1]:3000", true],
    ["https://evil.example", false],
    ["https://dabba-lake.vercel.app.evil.example", false],
    ["http://dabba-lake.vercel.app", false], // wrong scheme is a different origin
    ["null", false], // sandboxed frames
    ["file://", false],
    ["chrome-extension://abcdef", false],
  ])("%s → %s", (origin, ok) => expect(originAllowed(origin, own, [])).toBe(ok));

  it("honours MCP_ALLOWED_ORIGINS exactly", () => {
    const extra = allowedOrigins("https://tools.example.com, https://b.example:8443 ,not a url");
    expect(extra).toEqual(["https://tools.example.com", "https://b.example:8443"]);
    expect(originAllowed("https://tools.example.com", [], extra)).toBe(true);
    expect(originAllowed("https://sub.tools.example.com", [], extra)).toBe(false);
  });
});

describe("/mcp enforces it", () => {
  const list = (token: string, origin?: string) =>
    mcpPost(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(origin ? { origin } : {}),
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
    );

  it("refuses a foreign origin even with a valid token, and serves the same call without one", async () => {
    const { token } = await (await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify({ diet: "veg", city: "Pune" }) }))).json();

    const foreign = await list(token, "https://evil.example");
    expect(foreign.status).toBe(403);
    expect(foreign.headers.get("access-control-allow-origin")).toBeNull();

    const plain = await list(token);
    expect(plain.status).toBe(200);
    expect(plain.headers.get("x-request-id")).toMatch(/^req_[\w-]{12}$/); // every response names its request
    expect((await plain.json()).result.tools).toHaveLength(8);

    const local = await list(token, "http://localhost:6274");
    expect(local.status).toBe(200);
    expect(local.headers.get("access-control-allow-origin")).toBe("http://localhost:6274");
  });

  it("refuses before authentication, so a foreign page learns nothing about tokens", async () => {
    expect((await list("twg_not_a_real_token", "https://evil.example")).status).toBe(403);
    expect((await list("twg_not_a_real_token")).status).toBe(401);
  });

  it("answers CORS preflight only for allowed origins", async () => {
    const pre = (origin: string) => mcpOptions(new Request("http://localhost/mcp", { method: "OPTIONS", headers: { origin, "access-control-request-method": "POST" } }));
    const ok = pre("http://localhost:6274");
    expect(ok.status).toBe(204);
    expect(ok.headers.get("access-control-allow-headers")).toContain("authorization");
    expect(pre("https://evil.example").status).toBe(403);
  });
});
