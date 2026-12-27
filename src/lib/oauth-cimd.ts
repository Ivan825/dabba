/**
 * OAuth Client ID Metadata Documents (CIMD), the registration method the MCP authorization spec
 * recommends alongside dynamic registration: the client_id is an https URL, and the document at
 * that URL says who the client is and where it may be sent back to.
 *
 * Fetching a URL that a stranger chose is a server-side request, so the fetch is fenced in:
 *  - https only, a path is required, no credentials, query or fragment in the URL;
 *  - every address the host name resolves to must be public, checked inside the socket's own DNS
 *    lookup, so a name can't pass the check and then connect to 127.0.0.1 (DNS rebinding);
 *  - no redirects, 5 s timeout, 5 KB body cap, JSON only;
 *  - the document's client_id must equal the URL exactly; public clients only (no secrets);
 *  - at most 20 fetches per host per minute; good documents are cached for an hour.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { isIP } from "node:net";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { rateLimit } from "@/lib/auth";

export const CIMD_MAX_BYTES = 5 * 1024;
export const CIMD_TIMEOUT_MS = 5_000;
export const CIMD_CACHE_MS = 60 * 60 * 1000;

/** A client_id that names a metadata document: an https URL with a path, nothing else. */
export function isMetadataClientId(id: string): boolean {
  if (!id.startsWith("https://")) return false;
  try {
    const u = new URL(id);
    return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash && u.pathname.length > 1 && u.href === id;
  } catch {
    return false;
  }
}

/** True for addresses on the public internet; false for loopback, private, link-local, CGNAT, multicast and the like. */
export function isPublicAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false; // this-network, private, loopback, multicast/reserved
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
    if (a === 169 && b === 254) return false; // link-local, cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false; // 192.0.0.0/24 and TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
    return true;
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return false;
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]);
    if (/^f[cd]/.test(x)) return false; // unique local
    if (/^fe[89ab]/.test(x)) return false; // link-local
    if (x.startsWith("ff")) return false; // multicast
    if (x.startsWith("64:ff9b:")) return false; // NAT64 can reach private v4
    if (x.startsWith("2001:db8")) return false; // documentation
    return true;
  }
  return false;
}

export type MetadataClient = { id: string; name: string; redirectUris: string[] };
export type CimdError = { error: string };

/** Check a fetched document against the URL it came from. Pure. */
export function validateMetadataDocument(url: string, doc: unknown, validRedirectUri: (u: string) => boolean): MetadataClient | CimdError {
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return { error: "The client metadata document is not a JSON object." };
  const d = doc as Record<string, unknown>;
  if (d.client_id !== url) return { error: "The document's client_id does not match its URL." };
  const uris = Array.isArray(d.redirect_uris) ? d.redirect_uris : [];
  if (uris.length === 0 || uris.length > 10 || !uris.every((u): u is string => typeof u === "string" && validRedirectUri(u))) {
    return { error: "redirect_uris must list 1 to 10 https (or loopback http) URLs." };
  }
  // Clients such as ChatGPT declare a confidential method ("client_secret_basic", "private_key_jwt") in their
  // public document. dabba treats every client as public: the code is protected by PKCE (S256) and the exact
  // redirect URIs this document lists, not by a secret, so the declared method is accepted and not relied on.
  // A secret written into a public document is still refused: it can't be secret.
  const auth = d.token_endpoint_auth_method ?? "none";
  if (typeof auth !== "string" || !/^(?:none|client_secret_basic|client_secret_post|private_key_jwt)$/.test(auth)) return { error: "Unsupported token_endpoint_auth_method." };
  if ("client_secret" in d) return { error: "A client metadata document must not contain a client_secret." };
  const grants = d.grant_types;
  if (grants !== undefined && !(Array.isArray(grants) && grants.includes("authorization_code"))) return { error: "grant_types must include authorization_code." };
  const host = new URL(url).hostname;
  const name = typeof d.client_name === "string" && d.client_name.trim() ? d.client_name.trim().slice(0, 80) : host;
  return { id: url, name, redirectUris: uris };
}

type Fetcher = (url: string) => Promise<unknown>;

/** GET a small JSON document over https, refusing non-public addresses at connect time. */
export const fetchMetadataJson: Fetcher = (url) =>
  new Promise((resolve, reject) => {
    const u = new URL(url);
    if (isIP(u.hostname.replace(/^\[|\]$/g, ""))) return reject(new Error("Client ids must use a host name, not an IP address."));
    const req = request(
      u,
      {
        method: "GET",
        headers: { accept: "application/json", "user-agent": "dabba-oauth/1 (client metadata fetch)" },
        timeout: CIMD_TIMEOUT_MS,
        lookup: (hostname, options, cb) => {
          dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
            if (err) return cb(err, "", 4);
            const list = addresses as LookupAddress[];
            const bad = list.find((a) => !isPublicAddress(a.address));
            if (!list.length || bad) return cb(new Error("The client's host resolves to a non-public address."), "", 4);
            if ((options as { all?: boolean }).all) return (cb as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
            cb(null, list[0].address, list[0].family);
          });
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error(`The client metadata URL answered ${res.statusCode} (redirects are not followed).`));
        }
        if (!/json/i.test(String(res.headers["content-type"] ?? ""))) {
          res.resume();
          return reject(new Error("The client metadata document must be served as JSON."));
        }
        let size = 0;
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > CIMD_MAX_BYTES) {
            req.destroy(new Error("The client metadata document is larger than 5 KB."));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch {
            reject(new Error("The client metadata document is not valid JSON."));
          }
        });
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("The client metadata URL took too long to answer.")));
    req.on("error", reject);
    req.end();
  });

/**
 * Resolve a URL client_id: serve a fresh cached copy, else fetch, validate and store it in
 * oauth_clients (so authorization codes reference it like any registered client).
 */
export async function resolveMetadataClient(
  url: string,
  validRedirectUri: (u: string) => boolean,
  fetcher: Fetcher = fetchMetadataJson,
): Promise<MetadataClient | CimdError> {
  if (!isMetadataClientId(url)) return { error: "Not a valid client metadata URL." };
  const [cached] = await db.select().from(schema.oauthClients).where(eq(schema.oauthClients.id, url)).limit(1);
  if (cached && Date.now() - cached.createdAt.getTime() < CIMD_CACHE_MS) return { id: cached.id, name: cached.name, redirectUris: cached.redirectUris };
  if (!(await rateLimit(`cimd:${new URL(url).hostname}`, 20, 60_000))) return { error: "Too many metadata fetches for this host; try again in a minute." };
  let doc: unknown;
  try {
    doc = await fetcher(url);
  } catch (e) {
    return { error: (e as Error).message };
  }
  const client = validateMetadataDocument(url, doc, validRedirectUri);
  if ("error" in client) return client;
  await db
    .insert(schema.oauthClients)
    .values({ id: client.id, name: client.name, redirectUris: client.redirectUris })
    .onConflictDoUpdate({ target: schema.oauthClients.id, set: { name: client.name, redirectUris: client.redirectUris, createdAt: new Date() } });
  return client;
}
