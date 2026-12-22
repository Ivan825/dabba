import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { clientIp, createSession, rateLimit, verifyPassword } from "@/lib/auth";
import { json } from "@/lib/http";

const Login = z.object({ email: z.string().trim().toLowerCase().max(120), password: z.string().max(200) });

export async function POST(req: Request) {
  if (!rateLimit(`login:${clientIp(req)}`, 20, 60_000)) return json({ error: "RATE_LIMITED", message: "Too many attempts; wait a minute." }, { status: 429 });
  const parsed = Login.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "INVALID_INPUT", message: "Email and password are required." }, { status: 400 });
  const [u] = await db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email)).limit(1);
  if (!(await verifyPassword(parsed.data.password, u?.passwordHash ?? null))) {
    return json({ error: "BAD_CREDENTIALS", message: "That email and password don't match." }, { status: 401 });
  }
  await createSession(u.id);
  return json({ ok: true });
}
