import { body, withActor } from "@/lib/api";
import { forgetPreferences, setDislikes } from "@/lib/commerce/preferences";
import { json } from "@/lib/http";

/** Forget what Genie learned from ratings (spice comfort). */
export const DELETE = withActor(async (_req, actor) => json(await forgetPreferences(actor)));

/** PUT {dislikes: string[]}: foods to rank last in search (never hidden). */
export const PUT = withActor(async (req, actor) => json(await setDislikes(actor, (await body<{ dislikes?: unknown }>(req)).dislikes)));
