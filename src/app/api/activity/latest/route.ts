import { withPerson } from "@/lib/api";
import { recentActivity } from "@/lib/commerce/activity";
import { json } from "@/lib/http";

/** The most recent tool call made for this person (for "your first call just arrived" on Connect). */
export const GET = withPerson(async (_req, actor) => {
  const [last] = await recentActivity(actor, 1);
  return json({ last: last ? { via: last.via, tool: last.tool, ok: last.ok, at: last.at.toISOString() } : null });
});
