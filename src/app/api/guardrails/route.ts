import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { withPerson } from "@/lib/api";
import { json } from "@/lib/http";

/** The guardrail stops on this account: what was refused, by which rule, and when. */
export const GET = withPerson(async (_req, actor) =>
  json({
    events: await db
      .select()
      .from(schema.guardrailEvents)
      .where(eq(schema.guardrailEvents.userId, actor.id))
      .orderBy(desc(schema.guardrailEvents.at))
      .limit(50),
  }),
);
