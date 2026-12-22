import { withActor } from "@/lib/api";
import { getMenu } from "@/lib/commerce/catalogue";
import { json } from "@/lib/http";

export const GET = withActor<{ params: Promise<{ id: string }> }>(async (req, actor, { params }) => {
  const { id } = await params;
  const show = new URL(req.url).searchParams.get("show_unsafe") === "true";
  return json(await getMenu(actor, id, { show_unsafe: show }));
});
