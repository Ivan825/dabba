import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { actorFromBearer } from "@/lib/auth";
import { exchangeCode, issueCode, registerClient, s256, validRedirectUri } from "@/lib/oauth";
import { POST as tokenPOST } from "@/app/oauth/token/route";
import { db, schema } from "@/db";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("OAuth for MCP clients", () => {
  it.each([
    ["https://claude.ai/api/mcp/auth_callback", true],
    ["http://localhost:6274/oauth/callback", true],
    ["http://127.0.0.1:33418/callback", true],
    ["cursor://anysphere.cursor-retrieval/oauth/callback", true],
    ["http://evil.example.com/cb", false],
    ["javascript:alert(1)", false],
    ["https://ok.example.com/cb#frag", false],
    ["not a url", false],
  ])("redirect URI %s → %s", (uri, ok) => expect(validRedirectUri(uri)).toBe(ok));

  it("issues a working token only for the right verifier, client and redirect, once", async () => {
    const [u] = await db
      .insert(schema.users)
      .values({ email: `o-${crypto.randomUUID()}@test.local`, name: "OAuth Person", diet: "veg", address: defaultAddress("Pune"), isEval: true })
      .returning();
    const cid = await registerClient("Test Client", ["https://client.example/cb"]);
    const verifier = "v".repeat(50);
    const code = await issueCode(cid, u.id, "https://client.example/cb", s256(verifier));

    expect(await exchangeCode({ code, client_id: cid, redirect_uri: "https://client.example/cb", code_verifier: "wrong".repeat(10) })).toMatchObject({ error: "invalid_grant" });
    expect(await exchangeCode({ code, client_id: "cli_other", redirect_uri: "https://client.example/cb", code_verifier: verifier })).toMatchObject({ error: "invalid_grant" });
    expect(await exchangeCode({ code, client_id: cid, redirect_uri: "https://other.example/cb", code_verifier: verifier })).toMatchObject({ error: "invalid_grant" });

    const ok = await exchangeCode({ code, client_id: cid, redirect_uri: "https://client.example/cb", code_verifier: verifier });
    expect("access_token" in ok).toBe(true);
    const actor = await actorFromBearer(`Bearer ${(ok as { access_token: string }).access_token}`);
    expect(actor?.id).toBe(u.id);

    expect(await exchangeCode({ code, client_id: cid, redirect_uri: "https://client.example/cb", code_verifier: verifier })).toMatchObject({ error: "invalid_grant" });
  });

  it("rejects missing fields", async () => {
    expect(await exchangeCode({})).toMatchObject({ error: "invalid_request" });
  });

  it("a client that sends its client_id with HTTP Basic (as ChatGPT does) gets a token; PKCE is still checked", async () => {
    const [u] = await db
      .insert(schema.users)
      .values({ email: `ob-${crypto.randomUUID()}@test.local`, name: "Basic Person", diet: "veg", address: defaultAddress("Pune"), isEval: true })
      .returning();
    const cid = await registerClient("Basic Client", ["https://chatgpt.com/connector_platform_oauth_redirect"]);
    const verifier = "b".repeat(50);
    const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
    const call = async (v: string, code: string) =>
      tokenPOST(
        new Request("http://x/oauth/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Basic ${Buffer.from(`${cid}:anything`).toString("base64")}`, "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.1` },
          body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: redirect, code_verifier: v }).toString(),
        }),
      );
    const bad = await call("x".repeat(50), await issueCode(cid, u.id, redirect, s256(verifier)));
    expect(bad.status).toBe(400);
    const ok = await call(verifier, await issueCode(cid, u.id, redirect, s256(verifier)));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { access_token?: string }).access_token).toBeTruthy();
  });
});
