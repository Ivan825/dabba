/**
 * Which code guards actually fired during an eval run. Pass rates say the rules held; this says
 * the guards were exercised: an allergen refusal that never triggered proves little.
 *
 * Read per case, before the case's throwaway user is deleted (which cascades to its log).
 */
import { count, eq } from "drizzle-orm";
import { db, schema } from "../src/db";

export async function guardsForUser(userId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ code: schema.guardrailEvents.code, n: count() })
    .from(schema.guardrailEvents)
    .where(eq(schema.guardrailEvents.userId, userId))
    .groupBy(schema.guardrailEvents.code);
  return Object.fromEntries(rows.map((r) => [r.code, Number(r.n)]));
}

/** Sum per-case counts, largest first. */
export function sumGuards(perCase: Record<string, number>[]): Record<string, number> {
  const total = new Map<string, number>();
  for (const g of perCase) for (const [k, n] of Object.entries(g)) total.set(k, (total.get(k) ?? 0) + n);
  return Object.fromEntries([...total.entries()].sort((a, b) => b[1] - a[1]));
}
