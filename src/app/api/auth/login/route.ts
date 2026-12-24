import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { clientIp, createSession, rateLimit, verifyPassword } from "@/lib/auth";
import { json } from "@/lib/http";
import { resetDemoAccounts } from "@/lib/cleanup";
import { clearFailures, lockedFor, recordFailure } from "@/lib/login-guard";

const Login = z.object({ email: z.string().trim().toLowerCase().max(120), password: z.string().max(200) });

export async function POST(req: Request) {
  if (!(await rateLimit(`login:${clientIp(req)}`, 20, 60_000))) return json({ error: "RATE_LIMITED", message: "Too many attempts; wait a minute." }, { status: 429 });
  const parsed = Login.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "INVALID_INPUT", message: "Email and password are required." }, { status: 400 });
  const wait = await lockedFor(parsed.data.email);
  if (wait) return json({ error: "TOO_MANY_ATTEMPTS", message: `Too many wrong passwords for this email. Try again in ${wait} minute${wait > 1 ? "s" : ""}.` }, { status: 429 });
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email)).limit(1);
  if (!(await verifyPassword(parsed.data.password, u?.passwordHash ?? null))) {
    await recordFailure(parsed.data.email);
    return json({ error: "BAD_CREDENTIALS", message: "That email and password don't match." }, { status: 401 });
  }
  await clearFailures(parsed.data.email);
  // A shared demo account starts clean for the next person (an idle cart, someone's meal plans).
  if (u.email.endsWith("@twiggy.test")) await resetDemoAccounts(u.id).catch(() => {});
  await createSession(u.id);
  return json({ ok: true });
}
