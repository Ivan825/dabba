import { body, withPerson } from "@/lib/api";
import { createPlan, listPlans, type NewPlan } from "@/lib/commerce/meals";
import { json } from "@/lib/http";

/** The person's meal plans and the coming week's meals (processing any that are due first). */
export const GET = withPerson(async (_req, actor) => json(await listPlans(actor)));

/**
 * POST {source: {order_id} | {cart: true}, time: "HH:MM", on_date?: "YYYY-MM-DD", days?: [0-6],
 * mode: "auto" | "ask", max_total?, name?}. Only the person can plan meals, never an assistant.
 */
export const POST = withPerson(async (req, actor) => json(await createPlan(actor, await body<NewPlan>(req)), { status: 201 }));
