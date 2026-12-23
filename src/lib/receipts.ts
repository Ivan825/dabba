/**
 * Signed checkouts and receipts, after the shape of AP2's checkout mandate and receipt:
 *
 *   preview_order → checkout JWT: exactly what the person was shown (merchant, lines, total,
 *                   address) and which rules were checked for them (diet, allergens, area, open).
 *   place_order   → receipt JWT: the order, bound to the checkout by its SHA-256 hash.
 *
 * Both are ES256 JWS, verifiable by anyone against /.well-known/jwks.json, so "the order you
 * got is the order you saw, and it was checked against your rules" is provable, not promised.
 */
import { createHash } from "node:crypto";
import { exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT, type JWK } from "jose";
import { desc } from "drizzle-orm";
import { db, schema } from "@/db";

const ALG = "ES256";
type KeyRec = { kid: string; privateKey: CryptoKey; publicJwk: JWK };
const g = globalThis as unknown as { signingKey?: Promise<KeyRec> };

async function loadOrCreateKey(): Promise<KeyRec> {
  const [row] = await db.select().from(schema.signingKeys).orderBy(desc(schema.signingKeys.createdAt)).limit(1);
  if (row) {
    const privateKey = (await importJWK(JSON.parse(row.privateJwk), ALG)) as CryptoKey;
    return { kid: row.kid, privateKey, publicJwk: row.publicJwk as JWK };
  }
  const { privateKey, publicKey } = await generateKeyPair(ALG, { extractable: true });
  const publicJwk = await exportJWK(publicKey);
  const kid = createHash("sha256").update(JSON.stringify(publicJwk)).digest("base64url").slice(0, 16);
  const privateJwk = await exportJWK(privateKey);
  await db
    .insert(schema.signingKeys)
    .values({ kid, privateJwk: JSON.stringify(privateJwk), publicJwk: { ...publicJwk, kid, alg: ALG, use: "sig" } })
    .onConflictDoNothing();
  // If another instance won the race, use the stored key.
  return loadOrCreateKeyAgain(kid, privateKey, { ...publicJwk, kid, alg: ALG, use: "sig" });
}

async function loadOrCreateKeyAgain(kid: string, privateKey: CryptoKey, publicJwk: JWK): Promise<KeyRec> {
  const [row] = await db.select().from(schema.signingKeys).orderBy(desc(schema.signingKeys.createdAt)).limit(1);
  if (row && row.kid !== kid) return { kid: row.kid, privateKey: (await importJWK(JSON.parse(row.privateJwk), ALG)) as CryptoKey, publicJwk: row.publicJwk as JWK };
  return { kid, privateKey, publicJwk };
}

function key() {
  g.signingKey ??= loadOrCreateKey().catch((e) => {
    g.signingKey = undefined;
    throw e;
  });
  return g.signingKey;
}

export async function jwks() {
  const rows = await db.select({ publicJwk: schema.signingKeys.publicJwk }).from(schema.signingKeys);
  if (rows.length === 0) await key();
  const all = await db.select({ publicJwk: schema.signingKeys.publicJwk }).from(schema.signingKeys);
  return { keys: all.map((r) => r.publicJwk) };
}

export const sha256b64 = (s: string) => createHash("sha256").update(s).digest("base64url");

/** Load the signing key now, outside any transaction, so signing inside one never needs a second connection. */
export async function signingKeyReady() {
  await key();
}

async function sign(payload: Record<string, unknown>, typ: string, issuer: string, ttlSeconds?: number) {
  const k = await key();
  let jwt = new SignJWT(payload).setProtectedHeader({ alg: ALG, kid: k.kid, typ }).setIssuer(issuer).setIssuedAt();
  if (ttlSeconds) jwt = jwt.setExpirationTime(`${ttlSeconds}s`);
  return jwt.sign(k.privateKey);
}

export type CheckoutClaims = {
  confirmation_id: string;
  user: string;
  merchant: { id: string; name: string; city: string };
  lines: { dish_id: string; name: string; quantity: number; unit_price: number }[];
  total: { amount: number; currency: "INR" };
  deliver_to: string;
  rules_checked: { diet: string; avoid_allergens: string[]; in_delivery_city: boolean; restaurant_open: true };
  rules_not_checkable?: { allergens: string[] };
  required_acknowledgements: string[];
  /** Set when a meal booked ahead placed the order, rather than a preview the person said yes to. */
  placed_by?: string;
};

export function signCheckout(c: CheckoutClaims, issuer: string, ttlSeconds: number) {
  return sign({ vct: "dabba.checkout.1", ...c }, "dabba-checkout+jwt", issuer, ttlSeconds);
}

export function signReceipt(r: { order_id: string; confirmation_id: string; checkout_hash: string; total: { amount: number; currency: "INR" }; placed_at: string; acknowledged: string[] }, issuer: string) {
  return sign({ vct: "dabba.receipt.1", ...r }, "dabba-receipt+jwt", issuer);
}

/** Verify a checkout or receipt against our published keys. */
export async function verifyJwt(token: string) {
  const { keys } = await jwks();
  const header = JSON.parse(Buffer.from(token.split(".")[0] ?? "", "base64url").toString("utf8") || "{}") as { kid?: string };
  const jwk = keys.find((k) => (k as { kid?: string }).kid === header.kid);
  if (!jwk) throw new Error("Signed with a key this server does not publish.");
  const { payload, protectedHeader } = await jwtVerify(token, await importJWK(jwk as JWK, ALG), { clockTolerance: 60 * 60 * 24 * 365 });
  return { payload, header: protectedHeader };
}
