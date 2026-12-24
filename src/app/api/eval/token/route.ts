import { z } from "zod";
import { db, schema } from "@/db";
import { clientIp, createApiToken, rateLimit } from "@/lib/auth";
import { defaultAddress, normaliseCity } from "@/lib/geo";
import { baseUrl, json } from "@/lib/http";
import { normaliseAllergens, normaliseDiet, withVeganDairy } from "@/lib/safety";

// Lenient on purpose: an automated grader should never trip over a decimal budget, a numeric
// string, a single allergen string or extra fields. The profile itself is still validated.
const Body = z.looseObject({
  diet: z.string().default("veg"),
  allergens: z.union([z.array(z.string().max(40)).max(20), z.string().max(200)]).default([]),
  city: z.string().default("Bengaluru"),
  budget: z.coerce.number().positive().max(100000).default(500),
});

/**
 * Test-token endpoint for automated evaluation (required by the brief):
 * creates a fresh user with the given profile and returns a bearer token for /mcp.
 */
export async function POST(req: Request) {
  if (!(await rateLimit(`eval-token:${clientIp(req)}`, 600, 60_000))) {
    return json({ error: "RATE_LIMITED", message: "Too many test users from this address; wait a minute." }, { status: 429 });
  }
  const raw = await req.json().catch(() => ({}));
  const parsed = Body.safeParse(raw ?? {});
  if (!parsed.success) {
    return json({ error: "INVALID_INPUT", message: "Expected {diet, allergens, city, budget}.", issues: parsed.error.issues }, { status: 400 });
  }
  const diet = normaliseDiet(parsed.data.diet);
  if (!diet) return json({ error: "INVALID_INPUT", message: 'diet must be one of "veg", "vegan", "jain", "eggetarian", "nonveg".' }, { status: 400 });
  const city = normaliseCity(parsed.data.city);
  if (!city) {
    return json({ error: "INVALID_INPUT", message: "city must be one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune." }, { status: 400 });
  }
  const allergens = withVeganDairy(parsed.data.diet, normaliseAllergens(typeof parsed.data.allergens === "string" ? parsed.data.allergens.split(/[,;]/) : parsed.data.allergens));
  const budget = Math.round(parsed.data.budget);

  const id = crypto.randomUUID();
  const [user] = await db
    .insert(schema.users)
    .values({
      id,
      email: `eval-${id}@eval.twiggy.test`,
      name: `Eval user (${diet}${allergens.length ? `, no ${allergens.join("/")}` : ""})`,
      diet,
      allergens,
      defaultBudget: budget,
      address: defaultAddress(city),
      isEval: true,
      // No allergens field at all: "none" isn't known, so assistants are told to ask.
      allergiesConfirmed: !!raw && typeof raw === "object" && "allergens" in raw,
    })
    .returning({ id: schema.users.id });
  const { token } = await createApiToken(user.id, "eval");

  return json(
    {
      token,
      user_id: user.id,
      profile: { diet, allergens, city, budget, address: defaultAddress(city).line, ...(raw && typeof raw === "object" && "allergens" in raw ? {} : { allergies_confirmed: false }) },
      mcp_url: `${baseUrl(req)}/mcp`,
    },
    { status: 200 },
  );
}
