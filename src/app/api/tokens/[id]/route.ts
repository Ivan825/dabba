import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { withActor } from "@/lib/api";
import { json } from "@/lib/http";

export const DELETE = withActor<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => {
  const { id } = await params;
  await db
    .update(schema.apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.apiTokens.id, id), eq(schema.apiTokens.userId, actor.id)));
  return json({ ok: true });
});
