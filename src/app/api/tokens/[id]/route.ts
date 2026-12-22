import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { body, withActor } from "@/lib/api";
import { json } from "@/lib/http";

const CUISINES = ["North Indian", "South Indian", "Biryani", "Chinese", "Street Food", "Healthy", "Seafood", "Desserts"] as const;
const Limits = z.object({
  maxOrderTotal: z.number().int().min(50).max(100000).optional(),
  dailySpend: z.number().int().min(50).max(1000000).optional(),
  hours: z.tuple([z.number().int().min(0).max(24), z.number().int().min(0).max(24)]).optional(),
  cuisines: z.array(z.enum(CUISINES)).max(8).optional(),
  approveOnWeb: z.boolean().optional(),
});

/** Set what one connected assistant may do. Only the person (browser session) can change this. */
export const PATCH = withActor<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  if (actor.delegation) return json({ error: "FORBIDDEN", message: "An assistant cannot change its own limits." }, { status: 403 });
  const parsed = Limits.safeParse((await body<{ limits?: unknown }>(req)).limits ?? {});
  if (!parsed.success) return json({ error: "INVALID_INPUT", message: parsed.error.issues[0]?.message }, { status: 400 });
  const [row] = await db
    .update(schema.apiTokens)
    .set({ limits: parsed.data })
    .where(and(eq(schema.apiTokens.id, (await params).id), eq(schema.apiTokens.userId, actor.id)))
    .returning({ id: schema.apiTokens.id, limits: schema.apiTokens.limits });
  return row ? json(row) : json({ error: "NOT_FOUND" }, { status: 404 });
});

export const DELETE = withActor<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => {
  if (actor.delegation) return json({ error: "FORBIDDEN", message: "Revoke tokens from the Connect page." }, { status: 403 });
  await db
    .update(schema.apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.apiTokens.id, (await params).id), eq(schema.apiTokens.userId, actor.id)));
  return json({ ok: true });
});
