/**
 * The person's activity feed: every tool call an assistant (or Genie) made for them, with a short
 * summary and the outcome. It answers "what did Claude just do with my account?". Only small,
 * non-sensitive fields are summarised (a search query, a dish id, a total), never the address or
 * free text, and entries are kept for 7 days.
 */
import { inr } from "@/lib/money";
import { and, desc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "./users";

type Args = Record<string, unknown>;
const str = (v: unknown, max = 40) => (typeof v === "string" ? v.slice(0, max) : undefined);

/** One line describing a call, from its arguments and result. */
export function summarise(tool: string, args: Args, result: Args | undefined): string {
  const r = result ?? {};
  switch (tool) {
    case "search_restaurants":
      return [args.query ? `"${str(args.query)}"` : "", typeof r.count === "number" ? `→ ${r.count} restaurants` : ""].filter(Boolean).join(" ");
    case "get_menu":
      return str(args.restaurant_id) ?? "";
    case "add_to_cart":
      return [str(args.dish_id), args.quantity ? `×${Number(args.quantity)}` : "", args.for_member ? `for ${str(args.for_member, 20)}` : ""].filter(Boolean).join(" ");
    case "preview_order":
    case "view_cart":
      return typeof r.total === "number" ? `${inr(r.total)}` : "";
    case "place_order":
      return [typeof r.order_id === "string" ? r.order_id : "", typeof r.total === "number" ? `${inr(r.total)}` : ""].filter(Boolean).join(" ");
    case "track_order":
    case "cancel_order":
      return str(args.order_id) ?? str(r.order_id) ?? "";
    default:
      return "";
  }
}

export async function logToolCall(actor: Actor, tool: string, args: Args, outcome: { ok: boolean; result?: Args; errorCode?: string; ms: number; note?: string; requestId?: string }) {
  try {
    await db.insert(schema.toolCalls).values({
      userId: actor.id,
      via: actor.delegation?.label ?? "Genie",
      requestId: outcome.requestId?.slice(0, 64) ?? null,
      tool,
      summary: (outcome.note ?? summarise(tool, args, outcome.result)).slice(0, 120),
      ok: outcome.ok,
      errorCode: outcome.errorCode?.slice(0, 40) ?? null,
      ms: Math.round(outcome.ms),
    });
  } catch (e) {
    console.error("activity log failed", e);
  }
}

/** The person's recent activity, newest first. */
export async function recentActivity(actor: Actor, limit = 30) {
  return db
    .select({ requestId: schema.toolCalls.requestId, via: schema.toolCalls.via, tool: schema.toolCalls.tool, summary: schema.toolCalls.summary, ok: schema.toolCalls.ok, errorCode: schema.toolCalls.errorCode, ms: schema.toolCalls.ms, at: schema.toolCalls.at })
    .from(schema.toolCalls)
    .where(and(eq(schema.toolCalls.userId, actor.id), gte(schema.toolCalls.at, new Date(Date.now() - 7 * 86_400_000))))
    .orderBy(desc(schema.toolCalls.at))
    .limit(limit);
}
