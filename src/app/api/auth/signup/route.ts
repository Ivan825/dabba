import { z } from "zod";
import { db, schema } from "@/db";
import { clientIp, createSession, hashPassword, rateLimit } from "@/lib/auth";
import { CITIES, defaultAddress, localityProblem } from "@/lib/geo";
import { json } from "@/lib/http";
import { weakPassword } from "@/lib/password-policy";
import { DIETS, normaliseAllergens } from "@/lib/safety";

const Signup = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8).max(200),
  diet: z.enum(DIETS),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  budget: z.number().int().min(50).max(100000).default(500),
  city: z.enum(CITIES),
  locality: z.string().max(60).optional(),
});

export async function POST(req: Request) {
  if (!(await rateLimit(`signup:${clientIp(req)}`, 10, 60_000))) return json({ error: "RATE_LIMITED", message: "Too many sign-ups; wait a minute." }, { status: 429 });
  const parsed = Signup.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Check the form.", issues: parsed.error.issues }, { status: 400 });
  const d = parsed.data;
  const weak = weakPassword(d.password, d.email);
  if (weak) return json({ error: "WEAK_PASSWORD", message: weak }, { status: 400 });
  // An unknown locality used to fall back silently to the city's first one: a wrong address.
  const badLocality = localityProblem(d.city, d.locality);
  if (badLocality) return json(badLocality, { status: 400 });
  const [user] = await db
    .insert(schema.users)
    .values({
      email: d.email,
      name: d.name,
      passwordHash: await hashPassword(d.password),
      diet: d.diet,
      allergens: normaliseAllergens(d.allergens),
      defaultBudget: d.budget,
      address: defaultAddress(d.city, d.locality),
    })
    .onConflictDoNothing()
    .returning({ id: schema.users.id });
  if (!user) return json({ error: "EMAIL_TAKEN", message: "An account with that email already exists. Sign in instead." }, { status: 409 });
  await createSession(user.id);
  return json({ ok: true }, { status: 201 });
}
