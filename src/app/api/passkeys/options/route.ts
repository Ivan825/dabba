import { withPerson } from "@/lib/api";
import { baseUrl, json } from "@/lib/http";
import { registrationOptions } from "@/lib/passkeys";

/** POST /api/passkeys/options: the challenge for registering a passkey. Same-origin, the person only. */
export const POST = withPerson(async (req, actor) => {
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  if (origin && origin !== base && !base.startsWith(origin)) return json({ error: "FORBIDDEN", message: "Cross-origin requests are not allowed." }, { status: 403 });
  return json(await registrationOptions(actor, req));
});
