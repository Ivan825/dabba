import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "@/lib/commerce/users";
import { baseUrl } from "@/lib/http";
import { newId } from "@/lib/ids";

/**
 * Passkeys for approving big orders. Once a person registers one on their profile, approving an
 * order above ₹2,000 on dabba needs a passkey tap (fingerprint, face or device PIN) as well as the
 * second confirmation: a stolen session alone can't approve it.
 */
const CHALLENGE_MS = 5 * 60_000;

function party(req: Request) {
  const origin = baseUrl(req);
  return { origin, rpID: new URL(origin).hostname, rpName: "dabba" };
}

const b64u = {
  from: (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url"),
  to: (s: string) => new Uint8Array(Buffer.from(s, "base64url")),
};

export async function hasPasskey(userId: string) {
  const [row] = await db.select({ id: schema.passkeys.id }).from(schema.passkeys).where(eq(schema.passkeys.userId, userId)).limit(1);
  return !!row;
}

async function saveChallenge(userId: string, purpose: string, challenge: string) {
  await db.delete(schema.webauthnChallenges).where(and(eq(schema.webauthnChallenges.userId, userId), eq(schema.webauthnChallenges.purpose, purpose)));
  await db.insert(schema.webauthnChallenges).values({ id: newId("wac"), userId, purpose, challenge, expiresAt: new Date(Date.now() + CHALLENGE_MS) });
}

/** The challenge for this purpose, used once: it is deleted as it is read. */
async function takeChallenge(userId: string, purpose: string): Promise<string | null> {
  const rows = await db
    .delete(schema.webauthnChallenges)
    .where(and(eq(schema.webauthnChallenges.userId, userId), eq(schema.webauthnChallenges.purpose, purpose), gt(schema.webauthnChallenges.expiresAt, new Date())))
    .returning({ challenge: schema.webauthnChallenges.challenge });
  return rows[0]?.challenge ?? null;
}

export async function registrationOptions(actor: Actor, req: Request) {
  const { rpID, rpName } = party(req);
  const existing = await db.select({ id: schema.passkeys.id, transports: schema.passkeys.transports }).from(schema.passkeys).where(eq(schema.passkeys.userId, actor.id));
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: actor.email,
    userDisplayName: actor.name,
    userID: new TextEncoder().encode(actor.id),
    attestationType: "none",
    excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports })),
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
  });
  await saveChallenge(actor.id, "register", options.challenge);
  return options;
}

export async function registerPasskey(actor: Actor, req: Request, response: RegistrationResponseJSON) {
  const challenge = await takeChallenge(actor.id, "register");
  if (!challenge) return { ok: false as const, reason: "The request expired. Try adding the passkey again." };
  const { origin, rpID } = party(req);
  const v = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
  if (!v?.verified) return { ok: false as const, reason: "That passkey couldn't be verified." };
  const c = v.registrationInfo.credential;
  await db.insert(schema.passkeys).values({ id: c.id, userId: actor.id, publicKey: b64u.from(c.publicKey), counter: c.counter, transports: c.transports ?? [] }).onConflictDoNothing();
  return { ok: true as const };
}

export async function approvalPasskeyOptions(actor: Actor, req: Request, confirmationId: string) {
  const keys = await db.select({ id: schema.passkeys.id, transports: schema.passkeys.transports }).from(schema.passkeys).where(eq(schema.passkeys.userId, actor.id));
  if (!keys.length) return null;
  const options = await generateAuthenticationOptions({ rpID: party(req).rpID, allowCredentials: keys.map((k) => ({ id: k.id, transports: k.transports })), userVerification: "required" });
  await saveChallenge(actor.id, `approve:${confirmationId}`, options.challenge);
  return options;
}

/** Whether this passkey answer proves the person, for approving this one order. */
export async function verifyApprovalPasskey(actor: Actor, req: Request, confirmationId: string, response: AuthenticationResponseJSON): Promise<boolean> {
  const challenge = await takeChallenge(actor.id, `approve:${confirmationId}`);
  if (!challenge) return false;
  const [key] = await db.select().from(schema.passkeys).where(and(eq(schema.passkeys.id, response.id), eq(schema.passkeys.userId, actor.id)));
  if (!key) return false;
  const { origin, rpID } = party(req);
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: { id: key.id, publicKey: b64u.to(key.publicKey), counter: key.counter, transports: key.transports },
    requireUserVerification: true,
  }).catch(() => null);
  if (!v?.verified) return false;
  await db.update(schema.passkeys).set({ counter: v.authenticationInfo.newCounter }).where(eq(schema.passkeys.id, key.id));
  return true;
}
