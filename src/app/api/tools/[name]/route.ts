import { body, withActor } from "@/lib/api";
import { rateLimit } from "@/lib/auth";
import { baseUrl, json } from "@/lib/http";
import { callConsoleTool, isConsoleTool } from "@/lib/tool-console";

/**
 * POST /api/tools/:name {…arguments}: one MCP tool call from the tool console, as the signed-in
 * person. Same-origin browser sessions only; an assistant with a token uses /mcp.
 */
export const POST = withActor<{ params: Promise<{ name: string }> }>(async (req, actor, { params }) => {
  if (req.headers.get("authorization")) return json({ error: "USE_MCP", message: "Assistants call tools at /mcp; this console is for the signed-in person in the browser." }, { status: 400 });
  const origin = req.headers.get("origin");
  const base = baseUrl(req);
  if (origin && origin !== base && !base.startsWith(origin)) return json({ error: "FORBIDDEN", message: "Cross-origin calls are not allowed." }, { status: 403 });
  const { name } = await params;
  if (!isConsoleTool(name)) return json({ error: "NOT_FOUND", message: `No tool called ${name}.` }, { status: 404 });
  if (!(await rateLimit(`console:${actor.id}`, 60, 60_000))) return json({ error: "RATE_LIMITED", message: "At most 60 tool calls a minute; wait a little." }, { status: 429 });
  const args = await body(req);
  if (!args || typeof args !== "object" || Array.isArray(args)) return json({ error: "INVALID_INPUT", message: "Send the tool's arguments as a JSON object." }, { status: 400 });
  return json(await callConsoleTool(actor, name, args));
});
