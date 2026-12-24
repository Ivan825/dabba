import { sql, type SQL } from "drizzle-orm";
import { schema } from "@/db";
import type { Actor } from "@/lib/commerce/users";

/**
 * The public demo's staff, partner and rider accounts (ops@ / partner@ / rider@twiggy.test, with
 * the published demo password) are sandboxed: they see and act only on sandbox people, the demo,
 * guest and eval accounts, whose emails all end in "twiggy.test". Real sign-ups are invisible to
 * them, and a sandboxed partner's sold-out marks are seen only by sandbox shoppers.
 * A role given to a real email by the owner is not sandboxed.
 */
export const isSandboxEmail = (email: string | null | undefined) => !!email && /(?:^|[@.])twiggy\.test$/i.test(email.trim());

export const isSandboxed = (actor: Pick<Actor, "email" | "role">) => !!actor.role && isSandboxEmail(actor.email);

/** SQL: this users row is a sandbox person. */
export const sandboxUser: SQL = sql`(${schema.users.email} like '%@twiggy.test' or ${schema.users.email} like '%.twiggy.test')`;
