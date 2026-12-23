import { conversationHistory } from "@/agent/genie";
import { chatItems } from "@/agent/history";
import { withPerson } from "@/lib/api";
import { json } from "@/lib/http";

/** GET /api/genie/conversations/:id — raw messages; ?view=chat for what the chat shows. */
export const GET = withPerson<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const id = (await params).id;
  if (new URL(req.url).searchParams.get("view") === "chat") {
    const v = await chatItems(actor, id);
    return v ? json(v) : json({ error: "NOT_FOUND" }, { status: 404 });
  }
  const h = await conversationHistory(actor, id);
  return h ? json(h) : json({ error: "NOT_FOUND" }, { status: 404 });
});
