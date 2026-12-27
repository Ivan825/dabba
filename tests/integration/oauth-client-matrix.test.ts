import { describe, expect, it } from "vitest";
import { validRedirectUri } from "@/lib/oauth";
import { validateMetadataDocument } from "@/lib/oauth-cimd";

/**
 * Every MCP client's OAuth shape, checked against dabba's rules, so a client that would fail to connect
 * fails CI instead (ChatGPT's metadata document declares client_secret_basic, which dabba once refused).
 */
const CLIENTS: { name: string; redirect: string; auth?: string; grants?: string[] }[] = [
  { name: "Claude (claude.ai)", redirect: "https://claude.ai/api/mcp/auth_callback" },
  { name: "Claude (claude.com)", redirect: "https://claude.com/api/mcp/auth_callback" },
  { name: "ChatGPT", redirect: "https://chatgpt.com/connector_platform_oauth_redirect", auth: "client_secret_basic", grants: ["authorization_code", "refresh_token"] },
  { name: "ChatGPT (post)", redirect: "https://chatgpt.com/connector_platform_oauth_redirect", auth: "client_secret_post", grants: ["authorization_code", "refresh_token"] },
  { name: "VS Code", redirect: "https://vscode.dev/redirect", grants: ["authorization_code", "refresh_token"] },
  { name: "VS Code (loopback)", redirect: "http://127.0.0.1:33418/" },
  { name: "Cursor", redirect: "cursor://anysphere.cursor-mcp/oauth/callback" },
  { name: "Windsurf", redirect: "windsurf://codeium.windsurf/oauth/callback" },
  { name: "Claude Code / MCP Inspector / Gemini CLI / Goose", redirect: "http://localhost:6274/oauth/callback" },
  { name: "Zed", redirect: "zed://oauth/callback" },
  { name: "Mistral Le Chat", redirect: "https://chat.mistral.ai/oauth/callback" },
  { name: "Perplexity", redirect: "https://www.perplexity.ai/rest/connections/oauth_callback" },
  { name: "a client using private_key_jwt", redirect: "https://agent.example/cb", auth: "private_key_jwt" },
];

describe("MCP clients can connect", () => {
  it.each(CLIENTS.map((c) => [c.name, c] as const))("%s: redirect URI accepted", (_n, c) => expect(validRedirectUri(c.redirect)).toBe(true));
  it.each(CLIENTS.map((c) => [c.name, c] as const))("%s: client metadata document accepted", (_n, c) => {
    const id = "https://client.example/oauth/client.json";
    const doc = { client_id: id, client_name: c.name, redirect_uris: [c.redirect], ...(c.auth ? { token_endpoint_auth_method: c.auth } : {}), ...(c.grants ? { grant_types: c.grants } : {}) };
    expect(validateMetadataDocument(id, doc, validRedirectUri)).not.toHaveProperty("error");
  });
  it.each(["javascript:alert(1)", "data:text/html,x", "http://evil.example/cb", "file:///etc/passwd"])("still refuses %s", (u) => expect(validRedirectUri(u)).toBe(false));
});
