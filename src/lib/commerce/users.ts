import { eq } from "drizzle-orm";
import { audit } from "@/lib/audit";
import { db, outsideTransaction, schema } from "@/db";
import type { Address, DelegationLimits, HouseholdMember, Preferences } from "@/db/schema";
import type { Diet } from "@/lib/safety";

/** The signed-in person, as every commerce function sees them. */
export type Actor = {
  id: string;
  name: string;
  email: string;
  diet: Diet;
  allergens: string[];
  defaultBudget: number;
  address: Address;
  preferences: Preferences;
  household: HouseholdMember[];
  /** False when the account was made without saying its allergies; assistants are told to ask. */
  allergiesConfirmed?: boolean;
  /** Only for staff, restaurant partners and riders (customers have none). */
  role?: "staff" | "partner" | "rider";
  partnerRestaurantId?: string;
  /** Set when an assistant acts through an MCP token: which one, and its limits. */
  delegation?: { tokenId: string; label: string; limits: DelegationLimits; clientCaps?: { elicitationForm: boolean; elicitationUrl?: boolean; protocolVersion?: string; clientName?: string } };
};

export async function loadActor(userId: string): Promise<Actor | null> {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    diet: u.diet,
    allergens: u.allergens,
    defaultBudget: u.defaultBudget,
    address: u.address,
    preferences: u.preferences ?? {},
    household: u.household ?? [],
    ...(u.allergiesConfirmed === false ? { allergiesConfirmed: false } : {}),
    ...(u.role !== "customer" ? { role: u.role } : {}),
    ...(u.partnerRestaurantId ? { partnerRestaurantId: u.partnerRestaurantId } : {}),
  };
}

/** Allergies were stated (even "none"): the account no longer needs asking. */
export async function confirmAllergies(actor: Actor) {
  if (actor.allergiesConfirmed !== false) return;
  await db.update(schema.users).set({ allergiesConfirmed: true }).where(eq(schema.users.id, actor.id));
  actor.allergiesConfirmed = true;
}

export function profileSummary(a: Actor) {
  return {
    name: a.name,
    diet: a.diet,
    allergens: a.allergens,
    default_budget: a.defaultBudget,
    delivery_address: a.address.line,
    city: a.address.city,
    ...(a.allergiesConfirmed === false ? { allergies_confirmed: false } : {}),
    ...(a.household.length ? { household: a.household.map((m) => ({ name: m.name, diet: m.diet, allergens: m.allergens })) } : {}),
    ...(a.preferences.spiceComfort ? { learned: { spice_comfort: a.preferences.spiceComfort, from_ratings: a.preferences.spiceRatings ?? 0 } } : {}),
  };
}

/** Record a guardrail stop. Never throws: logging must not break the refusal itself. */
export async function logGuardrail(userId: string | null, code: string, tool: string, detail: Record<string, unknown> = {}) {
  try {
    // A refusal usually throws and rolls its transaction back; the log of it must stay.
    await outsideTransaction(() => db.insert(schema.guardrailEvents).values({ userId, code, tool, detail }));
  } catch (e) {
    console.error("guardrail log failed", e);
  }
}

/** Why this account can't be deleted now, if it can't: a shared demo account, or the email not typed to confirm. */
export function deletionRefused(actor: Pick<Actor, "email">, confirm: string | undefined): { error: string; message: string } | null {
  if (actor.email.endsWith("@twiggy.test")) return { error: "DEMO_ACCOUNT", message: "This is a shared demo account, so it can't be deleted. Sign up to try deleting your own." };
  if ((confirm ?? "").trim().toLowerCase() !== actor.email.toLowerCase()) return { error: "CONFIRMATION_MISMATCH", message: "Type your email exactly to confirm." };
  return null;
}

/** Deletes the account; every table that belongs to a person goes with it (foreign keys cascade). */
export async function deleteAccount(actor: Pick<Actor, "id">) {
  await db.delete(schema.users).where(eq(schema.users.id, actor.id));
  // Recorded without the email or name: only that this account id was deleted, by its owner.
  await audit({ actorId: actor.id, actorRole: "customer", action: "account.delete", target: actor.id });
}
