import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * A person's own model key, so their Genie turns run on it instead of the shared provider. Stored
 * encrypted (AES-256-GCM) with DATA_KEY, a server secret; never sent back, only its last 4
 * characters. Without DATA_KEY the feature is off: keys are never stored unprotected.
 */
export type OwnModel = { key: string; model: string; baseUrl: string };

const secret = () => (process.env.DATA_KEY ? createHash("sha256").update(process.env.DATA_KEY).digest() : null);
export const ownModelAvailable = () => !!secret();

export function encryptKey(plain: string): string {
  const k = secret();
  if (!k) throw new Error("DATA_KEY is not set");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function decryptKey(stored: string): string | null {
  const k = secret();
  if (!k) return null;
  try {
    const [iv, tag, body] = stored.split(".").map((p) => Buffer.from(p, "base64url"));
    const d = createDecipheriv("aes-256-gcm", k, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(body), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Common providers, so the person only picks one and pastes a key. */
export const PRESETS: Record<string, { baseUrl: string; label: string }> = {
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", label: "Google Gemini (AI Studio)" },
  groq: { baseUrl: "https://api.groq.com/openai/v1", label: "Groq" },
  openai: { baseUrl: "https://api.openai.com/v1", label: "OpenAI" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", label: "OpenRouter" },
};

export async function saveOwnModel(userId: string, m: OwnModel) {
  await db.update(schema.users).set({ ownModel: { key: encryptKey(m.key), model: m.model, baseUrl: m.baseUrl, last4: m.key.slice(-4) } }).where(eq(schema.users.id, userId));
}

export async function removeOwnModel(userId: string) {
  await db.update(schema.users).set({ ownModel: null }).where(eq(schema.users.id, userId));
}

/** The person's own model, decrypted, if they set one and this server can read it. */
export async function ownModelFor(userId: string): Promise<OwnModel | null> {
  const [u] = await db.select({ m: schema.users.ownModel }).from(schema.users).where(eq(schema.users.id, userId));
  if (!u?.m) return null;
  const key = decryptKey(u.m.key);
  return key ? { key, model: u.m.model, baseUrl: u.m.baseUrl } : null;
}

/** What the profile may show: provider, model, last 4 characters; never the key. */
export async function ownModelSummary(userId: string) {
  const [u] = await db.select({ m: schema.users.ownModel }).from(schema.users).where(eq(schema.users.id, userId));
  return u?.m ? { model: u.m.model, baseUrl: u.m.baseUrl, last4: u.m.last4 } : null;
}
