import { body, withPerson } from "@/lib/api";
import { json } from "@/lib/http";
import { rateSpice, type SpiceVerdict } from "@/lib/commerce/preferences";

/** POST {spice: "too_hot" | "just_right" | "too_mild"} after delivery. */
export const POST = withPerson<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const { spice } = await body<{ spice?: string }>(req);
  if (!["too_hot", "just_right", "too_mild"].includes(spice ?? "")) return json({ error: "INVALID_INPUT", message: "spice must be too_hot, just_right or too_mild." }, { status: 400 });
  return json(await rateSpice(actor, (await params).id, spice as SpiceVerdict));
});
