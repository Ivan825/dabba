import { afterAll, describe, expect, it, vi } from "vitest";
import { db, pool, schema } from "@/db";
import { actorFromBearer } from "@/lib/auth";
import { defaultAddress } from "@/lib/geo";
import { exchangeCode, findClient, issueCode, metadata, s256, validRedirectUri } from "@/lib/oauth";
import { fetchMetadataJson, isMetadataClientId, isPublicAddress, resolveMetadataClient, validateMetadataDocument } from "@/lib/oauth-cimd";

afterAll(async () => {
  await pool.end();
});

const url = () => `https://client.example/oauth/${crypto.randomUUID()}.json`;
const doc = (id: string, extra: Record<string, unknown> = {}) => ({
  client_id: id,
  client_name: "Example Assistant",
  redirect_uris: ["https://client.example/callback"],
  grant_types: ["authorization_code"],
  token_endpoint_auth_method: "none",
  ...extra,
});

describe("client ID metadata documents: which URLs count", () => {
  it.each([
    ["https://claude.ai/oauth/mcp-client-metadata", true],
    ["https://client.example/a.json", true],
    ["https://client.example/", false], // a path is required
    ["https://client.example", false],
    ["http://client.example/a.json", false],
    ["https://user:pw@client.example/a.json", false],
    ["https://client.example/a.json?x=1", false],
    ["https://client.example/a.json#f", false],
    ["cli_abc123", false],
  ])("%s → %s", (id, ok) => expect(isMetadataClientId(id)).toBe(ok));

  it.each([
    ["8.8.8.8", true],
    ["2606:4700:4700::1111", true],
    ["127.0.0.1", false],
    ["10.1.2.3", false],
    ["172.20.0.1", false],
    ["192.168.1.1", false],
    ["169.254.169.254", false], // cloud metadata
    ["100.64.0.1", false],
    ["0.0.0.0", false],
    ["::1", false],
    ["::ffff:127.0.0.1", false],
    ["fd00::1", false],
    ["fe80::1", false],
    ["64:ff9b::a00:1", false],
    ["not-an-ip", false],
  ])("address %s public → %s", (ip, ok) => expect(isPublicAddress(ip)).toBe(ok));
});

describe("client ID metadata documents: what a document must say", () => {
  const id = "https://client.example/meta.json";
  it("accepts a well-formed public client", () => {
    expect(validateMetadataDocument(id, doc(id), validRedirectUri)).toEqual({ id, name: "Example Assistant", redirectUris: ["https://client.example/callback"] });
  });
  it.each([
    ["a client_id that is not its own URL", doc("https://evil.example/meta.json")],
    ["no redirect URIs", doc(id, { redirect_uris: [] })],
    ["a javascript: redirect", doc(id, { redirect_uris: ["javascript:alert(1)"] })],
    ["plain http off loopback", doc(id, { redirect_uris: ["http://client.example/cb"] })],
    ["an unknown auth method", doc(id, { token_endpoint_auth_method: "tls_client_auth" })],
    ["a shared secret", doc(id, { client_secret: "s3cret" })],
    ["no authorization_code grant", doc(id, { grant_types: ["client_credentials"] })],
    ["not an object", ["https://client.example/callback"]],
  ])("rejects %s", (_, d) => expect(validateMetadataDocument(id, d, validRedirectUri)).toHaveProperty("error"));
  it.each(["client_secret_basic", "client_secret_post", "private_key_jwt"])("accepts a document declaring %s (ChatGPT does); PKCE still protects the code", (m) => {
    expect(validateMetadataDocument(id, doc(id, { token_endpoint_auth_method: m }), validRedirectUri)).toMatchObject({ id, redirectUris: ["https://client.example/callback"] });
  });
  it("falls back to the host name when the document has no name", () => {
    expect(validateMetadataDocument(id, doc(id, { client_name: "" }), validRedirectUri)).toMatchObject({ name: "client.example" });
  });
});

describe("client ID metadata documents: resolving and using one", () => {
  it("is advertised in the authorization server metadata", () => {
    expect(metadata("https://x.test")).toMatchObject({ client_id_metadata_document_supported: true });
  });

  it("fetches once, caches, and runs the full code flow with the URL as client_id", async () => {
    const id = url();
    const fetcher = vi.fn(async () => doc(id));
    expect(await resolveMetadataClient(id, validRedirectUri, fetcher)).toMatchObject({ id, name: "Example Assistant" });
    expect(await resolveMetadataClient(id, validRedirectUri, fetcher)).toMatchObject({ id });
    expect(fetcher).toHaveBeenCalledTimes(1);

    // findClient now serves it from the cache, marked as a metadata client.
    const found = await findClient(id);
    expect(found).toMatchObject({ client: { id, metadataUrl: id } });

    const [u] = await db
      .insert(schema.users)
      .values({ email: `cimd-${crypto.randomUUID()}@test.local`, name: "CIMD Person", diet: "veg", address: defaultAddress("Pune"), isEval: true })
      .returning();
    const verifier = "w".repeat(50);
    const code = await issueCode(id, u.id, "https://client.example/callback", s256(verifier));
    expect(await exchangeCode({ code, client_id: "https://client.example/other.json", redirect_uri: "https://client.example/callback", code_verifier: verifier })).toMatchObject({
      error: "invalid_grant",
    });
    const ok = await exchangeCode({ code, client_id: id, redirect_uri: "https://client.example/callback", code_verifier: verifier });
    expect("access_token" in ok).toBe(true);
    expect((await actorFromBearer(`Bearer ${(ok as { access_token: string }).access_token}`))?.id).toBe(u.id);
  });

  it("stores nothing when the document is bad or the fetch fails", async () => {
    const id = url();
    expect(await resolveMetadataClient(id, validRedirectUri, async () => doc("https://evil.example/x.json"))).toHaveProperty("error");
    expect(await resolveMetadataClient(id, validRedirectUri, async () => Promise.reject(new Error("boom")))).toEqual({ error: "boom" });
    expect(await findClient(id).catch(() => null)).not.toHaveProperty("client");
  });

  it("refuses to fetch from loopback or an IP literal, before any request is sent", async () => {
    await expect(fetchMetadataJson("https://localhost/meta.json")).rejects.toThrow(/non-public/);
    await expect(fetchMetadataJson("https://127.0.0.1/meta.json")).rejects.toThrow(/host name/);
    await expect(fetchMetadataJson("https://[::1]/meta.json")).rejects.toThrow(/host name/);
  });
});
