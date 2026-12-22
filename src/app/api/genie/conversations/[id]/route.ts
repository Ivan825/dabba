import { conversationHistory } from "@/agent/genie";
import { withActor } from "@/lib/api";
import { json } from "@/lib/http";

export const GET = withActor<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => {
  const h = await conversationHistory(actor, (await params).id);
  return h ? json(h) : json({ error: "NOT_FOUND" }, { status: 404 });
});
