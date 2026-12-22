import { withActor } from "@/lib/api";
import { closeGroup } from "@/lib/commerce/groups";
import { json } from "@/lib/http";

export const POST = withActor<{ params: Promise<{ id: string }> }>(async (_req, actor, { params }) => {
  await closeGroup(actor, (await params).id);
  return json({ ok: true });
});
