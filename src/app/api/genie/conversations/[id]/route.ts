import { conversationHistory } from "@/agent/genie";
import { chatItems } from "@/agent/history";
import { withPerson } from "@/lib/api";
import { deleteConversation } from "@/lib/chats";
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

/**
 * DELETE /api/genie/conversations/:id — deletes one of the person's chats: its messages, and the
 * 👍/👎 notes that copied its text. Only the person themselves, never an assistant's token.
 */
export const DELETE = withPerson<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => {
  return (await deleteConversation(actor.id, (await params).id)) ? json({ deleted: true }) : json({ error: "NOT_FOUND" }, { status: 404 });
});

