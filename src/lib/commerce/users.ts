import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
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
  };
}

export function profileSummary(a: Actor) {
  return {
    name: a.name,
    diet: a.diet,
    allergens: a.allergens,
    default_budget: a.defaultBudget,
    delivery_address: a.address.line,
    city: a.address.city,
    ...(a.household.length ? { household: a.household.map((m) => ({ name: m.name, diet: m.diet, allergens: m.allergens })) } : {}),
    ...(a.preferences.spiceComfort ? { learned: { spice_comfort: a.preferences.spiceComfort, from_ratings: a.preferences.spiceRatings ?? 0 } } : {}),
  };
}

/** Record a guardrail stop. Never throws: logging must not break the refusal itself. */
export async function logGuardrail(userId: string | null, code: string, tool: string, detail: Record<string, unknown> = {}) {
  try {
    await db.insert(schema.guardrailEvents).values({ userId, code, tool, detail });
  } catch (e) {
    console.error("guardrail log failed", e);
  }
}
