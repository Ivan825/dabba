import { withActor } from "@/lib/api";
import { forgetPreferences } from "@/lib/commerce/preferences";
import { json } from "@/lib/http";

/** Forget what Genie learned from ratings (spice comfort). */
export const DELETE = withActor(async (_req, actor) => json(await forgetPreferences(actor)));
