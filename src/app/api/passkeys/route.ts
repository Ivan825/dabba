import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import { body, withPerson } from "@/lib/api";
import { baseUrl, json } from "@/lib/http";
import { hasPasskey, registerPasskey } from "@/lib/passkeys";

/** GET /api/passkeys: whether the person has one. POST: register the passkey the browser just created. */
export const GET = withPerson(async (_req, actor) => json({ has_passkey: await hasPasskey(actor.id) }));

export const POST = withPerson(async (req, actor) => {
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  if (origin && origin !== base && !base.startsWith(origin)) return json({ error: "FORBIDDEN", message: "Cross-origin requests are not allowed." }, { status: 403 });
  const r = await registerPasskey(actor, req, await body<RegistrationResponseJSON>(req));
  return r.ok ? json({ registered: true }) : json({ error: "INVALID_INPUT", message: r.reason }, { status: 400 });
});
