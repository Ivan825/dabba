import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { body, withActor } from "@/lib/api";
import { CITIES, defaultAddress, localityProblem } from "@/lib/geo";
import { destroySession } from "@/lib/auth";
import { baseUrl, json } from "@/lib/http";
import { DIETS, mergeAllergenEdit, normaliseAllergens } from "@/lib/safety";
import { deleteAccount, deletionRefused, loadActor, profileSummary } from "@/lib/commerce/users";

export const GET = withActor(async (_req, actor) => json({ ...profileSummary(actor), email: actor.email, address: actor.address, household: actor.household }));

const Patch = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  diet: z.enum(DIETS).optional(),
  allergens: z.array(z.string().max(40)).max(20).optional(),
  /** The allergy list this edit started from: only the person's own changes are applied on top of what is stored now. */
  allergens_base: z.array(z.string().max(40)).max(20).optional(),
  /** Removing an allergy must be confirmed: dishes with it start showing everywhere. */
  confirm_remove: z.boolean().optional(),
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
  // Allergies: apply what this edit added and removed to the list stored now, so an allergy saved
  // from another tab since this page opened is never dropped; a removal needs confirming.
  let allergens: string[] | undefined;
  if (d.allergens) {
    const { next, removed } = mergeAllergenEdit(actor.allergens, d.allergens, d.allergens_base);
    if (removed.length && !d.confirm_remove) {
      return json(
        { error: "CONFIRM_REMOVE", remove: removed, message: `Removing ${removed.join(", ").replace(/_/g, " ")} means Genie and every connected assistant will start showing dishes with it. Confirm to remove.` },
        { status: 409 },
      );
    }
    allergens = next;
  }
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
      ...(allergens ? { allergens, allergiesConfirmed: true } : {}),
      ...(d.budget ? { defaultBudget: d.budget } : {}),
      ...(address ? { address } : {}),
      ...(d.household ? { household: d.household.map((m) => ({ name: m.name, diet: m.diet, allergens: normaliseAllergens(m.allergens) })) } : {}),
    })
    .where(eq(schema.users.id, actor.id));
  const updated = (await loadActor(actor.id))!;
  return json({ ...profileSummary(updated), email: updated.email, address: updated.address });
});

/**
 * DELETE /api/me {confirm: "<your email>"}: deletes the account and everything it owns (profile,
 * household, cart, orders, chats, meal plans, connected assistants and their tokens). From the
 * person's own browser session only: an assistant's token can never delete an account. The shared
 * demo accounts can't be deleted.
 */
export const DELETE = withActor(async (req, actor) => {
  if (req.headers.get("authorization")) return json({ error: "FORBIDDEN", message: "An account can only be deleted from your own browser, signed in." }, { status: 403 });
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  if (origin && origin !== base && !base.startsWith(origin)) return json({ error: "FORBIDDEN", message: "Cross-origin requests are not allowed." }, { status: 403 });
  const b = await body<{ confirm?: string }>(req);
  const refused = deletionRefused(actor, b.confirm);
  if (refused) return json(refused, { status: 400 });
  await destroySession();
  await deleteAccount(actor);
  return json({ deleted: true });
});
