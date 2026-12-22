import { and, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { body, withActor } from "@/lib/api";
import { createApiToken } from "@/lib/auth";
import { json } from "@/lib/http";

export const GET = withActor(async (_req, actor) => {
  const rows = await db
    .select({ id: schema.apiTokens.id, label: schema.apiTokens.label, prefix: schema.apiTokens.prefix, createdAt: schema.apiTokens.createdAt, lastUsedAt: schema.apiTokens.lastUsedAt })
    .from(schema.apiTokens)
    .where(and(eq(schema.apiTokens.userId, actor.id), isNull(schema.apiTokens.revokedAt)))
    .orderBy(desc(schema.apiTokens.createdAt));
  return json({ tokens: rows });
});

/** Create an MCP token. The token is shown once in the response and never again. */
export const POST = withActor(async (req, actor) => {
  const { label } = await body<{ label?: string }>(req);
  const { token, id } = await createApiToken(actor.id, (label || "MCP client").trim());
  return json({ id, token }, { status: 201 });
});
