import { body, withActor } from "@/lib/api";
import { decideApproval } from "@/lib/commerce/approvals";
import { baseUrl, json } from "@/lib/http";

/**
 * POST /api/approvals/:id {decision: "approve" | "decline", second?: true}
 * The person's answer to an assistant's order. Same-origin only; an assistant's own token is refused.
 */
export const POST = withActor<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  if (origin && origin !== base && !base.startsWith(origin)) return json({ error: "FORBIDDEN", message: "Cross-origin approval is not allowed." }, { status: 403 });
  const { id } = await params;
  const b = await body<{ decision?: string; second?: boolean }>(req);
  if (b.decision !== "approve" && b.decision !== "decline") return json({ error: "INVALID_INPUT", message: 'decision must be "approve" or "decline".' }, { status: 400 });
  return json(await decideApproval(actor, id, b.decision, { second: b.second === true }));
});
