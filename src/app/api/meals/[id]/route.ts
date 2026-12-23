import { body, withPerson } from "@/lib/api";
import { deletePlan, setPlanPaused } from "@/lib/commerce/meals";
import { json } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** PATCH {paused: boolean}: pausing drops meals not yet ordered; resuming schedules the coming week. */
export const PATCH = withPerson<Ctx>(async (req, actor, { params }) => {
  const { paused } = await body<{ paused?: boolean }>(req);
  if (typeof paused !== "boolean") return json({ error: "INVALID_INPUT", message: "paused (true or false) is required." }, { status: 400 });
  return json(await setPlanPaused(actor, (await params).id, paused));
});

export const DELETE = withPerson<Ctx>(async (_req, actor, { params }) => json(await deletePlan(actor, (await params).id)));
