/**
 * A minimal OAuth 2.1 authorization server for MCP clients: dynamic client registration or a
 * client ID metadata document (an https client_id, see oauth-cimd.ts), authorization code with
 * PKCE (S256 only), public clients. The access token it issues is an
 * ordinary per-user Twiggy token, so /mcp and every guardrail behind it are unchanged.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { createApiToken } from "@/lib/auth";
import { sha256 } from "@/lib/ids";
import { isMetadataClientId, resolveMetadataClient } from "@/lib/oauth-cimd";

export const CODE_TTL_MS = 5 * 60 * 1000;

export function metadata(base: string) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    scopes_supported: ["twiggy"],
  };
}

export function protectedResource(base: string) {
  return { resource: `${base}/mcp`, authorization_servers: [base], bearer_methods_supported: ["header"], scopes_supported: ["twiggy"], resource_name: "Twiggy" };
}

/** Redirect URIs must be https, or http on loopback for desktop clients. No fragments. */
export function validRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    if (u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return true;
    // Native app schemes such as cursor:// or vscode:// are allowed; javascript: and data: are not.
    return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol) && !["javascript:", "data:", "file:", "http:"].includes(u.protocol);
  } catch {
    return false;
  }
}

export async function registerClient(name: string, redirectUris: string[]) {
  const id = `cli_${randomBytes(12).toString("base64url")}`;
  await db.insert(schema.oauthClients).values({ id, name: name.slice(0, 80) || "MCP client", redirectUris });
  return id;
}

export type OAuthClient = { id: string; name: string; redirectUris: string[]; metadataUrl?: string };

/** A registered client, or one described by the metadata document its https client_id points at. */
export async function findClient(id: string): Promise<{ client: OAuthClient } | { error: string }> {
  if (isMetadataClientId(id)) {
    const r = await resolveMetadataClient(id, validRedirectUri);
    return "error" in r ? r : { client: { ...r, metadataUrl: id } };
  }
  const [c] = await db.select().from(schema.oauthClients).where(eq(schema.oauthClients.id, id)).limit(1);
  return c ? { client: { id: c.id, name: c.name, redirectUris: c.redirectUris } } : { error: "Unknown app." };
}

export async function getClient(id: string): Promise<OAuthClient | null> {
  const r = await findClient(id);
  return "client" in r ? r.client : null;
}

export async function issueCode(clientId: string, userId: string, redirectUri: string, codeChallenge: string) {
  const code = randomBytes(32).toString("base64url");
  await db.insert(schema.oauthCodes).values({ codeHash: sha256(code), clientId, userId, redirectUri, codeChallenge, expiresAt: new Date(Date.now() + CODE_TTL_MS) });
  return code;
}

export const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

export type TokenError = { error: "invalid_request" | "invalid_grant" | "invalid_client" | "unsupported_grant_type"; error_description: string };

/** Exchange a code for an access token. Single use; PKCE verified; bound to client and redirect URI. */
export async function exchangeCode(p: { code?: string; client_id?: string; redirect_uri?: string; code_verifier?: string }): Promise<{ access_token: string } | TokenError> {
  if (!p.code || !p.client_id || !p.redirect_uri || !p.code_verifier) return { error: "invalid_request", error_description: "code, client_id, redirect_uri and code_verifier are required." };
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.oauthCodes)
      .where(and(eq(schema.oauthCodes.codeHash, sha256(p.code!)), isNull(schema.oauthCodes.usedAt)))
      .for("update");
    if (!row || row.expiresAt.getTime() < Date.now()) return { error: "invalid_grant", error_description: "The code is invalid, used or expired." } as TokenError;
    if (row.clientId !== p.client_id || row.redirectUri !== p.redirect_uri) return { error: "invalid_grant", error_description: "The code was issued to a different client or redirect URI." } as TokenError;
    if (s256(p.code_verifier!) !== row.codeChallenge) return { error: "invalid_grant", error_description: "PKCE verification failed." } as TokenError;
    await tx.update(schema.oauthCodes).set({ usedAt: new Date() }).where(eq(schema.oauthCodes.codeHash, row.codeHash));
    // Read the stored name directly: no metadata fetch inside the transaction.
    const [client] = await tx.select({ name: schema.oauthClients.name }).from(schema.oauthClients).where(eq(schema.oauthClients.id, row.clientId));
    const { token } = await createApiToken(row.userId, `OAuth · ${client?.name ?? "MCP client"}`);
    return { access_token: token };
  });
}
