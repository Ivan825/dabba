import { withPerson } from "@/lib/api";
import { baseUrl, json } from "@/lib/http";
import { approvalPasskeyOptions } from "@/lib/passkeys";

/** POST /api/approvals/:id/passkey: the passkey challenge for approving this one order. Same-origin, the person only. */
export const POST = withPerson<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  if (origin && origin !== base && !base.startsWith(origin)) return json({ error: "FORBIDDEN", message: "Cross-origin requests are not allowed." }, { status: 403 });
  const options = await approvalPasskeyOptions(actor, req, (await params).id);
  return options ? json(options) : json({ error: "NOT_FOUND", message: "No passkey is registered." }, { status: 404 });
});
