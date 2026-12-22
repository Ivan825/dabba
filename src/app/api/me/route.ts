import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { body, withActor } from "@/lib/api";
import { CITIES, defaultAddress, localityProblem } from "@/lib/geo";
import { json } from "@/lib/http";
import { DIETS, normaliseAllergens } from "@/lib/safety";
import { loadActor, profileSummary } from "@/lib/commerce/users";

export const GET = withActor(async (_req, actor) => json({ ...profileSummary(actor), email: actor.email, address: actor.address, household: actor.household }));

const Patch = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  diet: z.enum(DIETS).optional(),
  allergens: z.array(z.string().max(40)).max(20).optional(),
  budget: z.number().int().min(50).max(100000).optional(),
  city: z.enum(CITIES).optional(),
  locality: z.string().max(60).optional(),
  line: z.string().trim().max(160).optional(),
  household: z
    .array(z.object({ name: z.string().trim().min(1).max(30), diet: z.enum(DIETS), allergens: z.array(z.string().max(40)).max(20).default([]) }))
    .max(8)
    .optional(),
});

export const PATCH = withActor(async (req, actor) => {
  if (actor.delegation) return json({ error: "FORBIDDEN", message: "An assistant cannot change the profile." }, { status: 403 });
  const parsed = Patch.safeParse(await body(req));
  if (!parsed.success) return json({ error: "INVALID_INPUT", message: parsed.error.issues[0]?.message }, { status: 400 });
  const d = parsed.data;
  const badLocality = localityProblem(d.city ?? (actor.address.city as (typeof CITIES)[number]), d.locality);
  if (badLocality) return json(badLocality, { status: 400 });
  const address =
    d.city || d.locality || d.line
      ? { ...defaultAddress(d.city ?? (actor.address.city as (typeof CITIES)[number]), d.locality ?? (d.city ? undefined : actor.address.locality)), ...(d.line ? { line: d.line } : {}) }
      : undefined;
  await db
    .update(schema.users)
    .set({
      ...(d.name ? { name: d.name } : {}),
      ...(d.diet ? { diet: d.diet } : {}),
      ...(d.allergens ? { allergens: normaliseAllergens(d.allergens) } : {}),
      ...(d.budget ? { defaultBudget: d.budget } : {}),
      ...(address ? { address } : {}),
      ...(d.household ? { household: d.household.map((m) => ({ name: m.name, diet: m.diet, allergens: normaliseAllergens(m.allergens) })) } : {}),
    })
    .where(eq(schema.users.id, actor.id));
  const updated = (await loadActor(actor.id))!;
  return json({ ...profileSummary(updated), email: updated.email, address: updated.address });
});
