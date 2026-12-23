import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { withPerson } from "@/lib/api";
import { json } from "@/lib/http";

export const GET = withPerson(async (_req, actor) =>
  json({
    conversations: await db
      .select({ id: schema.conversations.id, title: schema.conversations.title, updatedAt: schema.conversations.updatedAt })
      .from(schema.conversations)
      .where(eq(schema.conversations.userId, actor.id))
      .orderBy(desc(schema.conversations.updatedAt))
      .limit(20),
  }),
);
