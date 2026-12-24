import { db, schema } from "@/db";
import { clientIp, createSession, rateLimit } from "@/lib/auth";
import { CITIES, defaultAddress, normaliseCity } from "@/lib/geo";
import { json } from "@/lib/http";
import { normaliseAllergens, normaliseDiet } from "@/lib/safety";

/** "Try without an account": a throwaway guest with a chosen profile, signed in straight away. */
export async function POST(req: Request) {
  if (!(await rateLimit(`guest:${clientIp(req)}`, 20, 60_000))) return json({ error: "RATE_LIMITED", message: "Too many guests; wait a minute." }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { diet?: string; allergens?: string[]; city?: string };
  const id = crypto.randomUUID();
  const city = normaliseCity(b.city) ?? CITIES[0];
  const diet = normaliseDiet(b.diet) ?? "veg";
  await db.insert(schema.users).values({
    id,
    email: `guest-${id}@guest.twiggy.test`,
    name: "Guest",
    diet,
    allergens: normaliseAllergens(b.allergens ?? []),
    defaultBudget: 500,
    address: defaultAddress(city),
    isEval: true,
  });
  await createSession(id);
  return json({ ok: true }, { status: 201 });
}
