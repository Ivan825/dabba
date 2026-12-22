import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { body, withActor } from "@/lib/api";
import { createApiToken } from "@/lib/auth";
import { json } from "@/lib/http";

export const GET = withActor(async (_req, actor) => {
  if (actor.delegation) return json({ error: "FORBIDDEN", message: "An assistant cannot list tokens." }, { status: 403 });
  const rows = await db
    .select({ id: schema.apiTokens.id, label: schema.apiTokens.label, prefix: schema.apiTokens.prefix, createdAt: schema.apiTokens.createdAt, lastUsedAt: schema.apiTokens.lastUsedAt, limits: schema.apiTokens.limits })
    .from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.userId, actor.id), isNull(schema.apiTokens.revokedAt)))
    .orderBy(desc(schema.apiTokens.createdAt));
  return json({ tokens: rows });
});

/** Create an MCP token. The token is shown once in the response and never again. */
export const POST = withActor(async (req, actor) => {
  if (actor.delegation) return json({ error: "FORBIDDEN", message: "An assistant cannot mint tokens." }, { status: 403 });
  const { label } = await body<{ label?: string }>(req);
  const { token, id } = await createApiToken(actor.id, (label || "MCP client").trim());
  return json({ id, token }, { status: 201 });
});
