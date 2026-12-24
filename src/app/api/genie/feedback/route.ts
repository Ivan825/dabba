import { body, withPerson } from "@/lib/api";
import { rateLimit } from "@/lib/auth";
import { recordFeedback, type FeedbackInput } from "@/lib/commerce/feedback";
import { json } from "@/lib/http";

/** POST {helpful, note?, asked, reply, tools?, conversation_id?}: the person's rating of one Genie reply. */
export const POST = withPerson(async (req, actor) => {
  if (!(await rateLimit(`feedback:${actor.id}`, 30, 60_000))) return json({ error: "RATE_LIMITED", message: "Too many ratings; try again in a minute." }, { status: 429 });
  return json(await recordFeedback(actor, await body<FeedbackInput>(req)), { status: 201 });
});
