/**
 * How to connect each AI assistant to dabba's MCP server: one-click links where the client has
 * them, else a one-line command, a config snippet, or the in-app steps. Every snippet is built from
 * the server URL and, if the person chose to use one, their token (otherwise the client signs in
 * with OAuth). Formats are from each client's own documentation (checked December 2026).
 */
export type Group = "chat" | "code" | "build";
export type ConnectClient = {
  id: string;
  name: string;
  group: Group;
  /** A one-click install link, if the client has one. */
  link?: (url: string, token?: string) => string;
  /** Things to copy: a command, a config file, or code. */
  snippets?: (url: string, token?: string) => { title: string; code: string }[];
  /** In-app steps (chat apps): no file, no command. */
  steps?: string[];
  /** Whether a bearer token can be used here (otherwise it's sign-in only). */
  token: boolean;
  note?: string;
};

export const SERVER = "dabba";
const bearer = (token?: string) => (token ? { Authorization: `Bearer ${token}` } : undefined);
const b64 = (s: string) => (typeof btoa === "function" ? btoa(s) : Buffer.from(s).toString("base64"));
const json = (o: unknown) => JSON.stringify(o, null, 2);
const T = (token?: string) => token ?? "<your token>";

export const CLIENTS: ConnectClient[] = [
  // ─── Chat apps: paste the URL, sign in on dabba, done ───
  {
    id: "claude",
    name: "Claude",
    group: "chat",
    token: true,
    steps: [
      "Open claude.ai → Customize → Connectors (or Settings → Connectors in the desktop app).",
      "Add custom connector, paste the URL above, and choose Add.",
      "Choose Connect: you sign in on dabba and approve once. No token needed.",
      "It's on the Claude mobile app too, under the same account.",
    ],
    note: "Prefer a token? In the connector's advanced settings, add the header Authorization: Bearer <your token>.",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    group: "chat",
    token: false,
    steps: [
      "Turn on developer mode in ChatGPT's settings.",
      "Plugins → + → Add custom MCP server, paste the URL above.",
      "Authentication: OAuth. Create, then Install: you sign in on dabba and approve once.",
    ],
  },
  {
    id: "gemini",
    name: "Gemini",
    group: "chat",
    token: false,
    steps: ["On gemini.google.com (web), open Connected apps and add a custom MCP server.", "Paste the URL above and sign in on dabba when asked."],
    note: "Gemini's custom MCP connectors are new and web-only; if your account doesn't show the option yet, use Antigravity below.",
  },
  {
    id: "copilot-studio",
    name: "Microsoft Copilot Studio",
    group: "chat",
    token: true,
    steps: ["In your agent: Tools → Add a tool → New tool → Model Context Protocol.", "Name it dabba, paste the URL above.", "Authentication: OAuth 2.0 with Dynamic discovery (or API key, header Authorization, value Bearer <your token>)."],
  },
  {
    id: "lechat",
    name: "Mistral Le Chat",
    group: "chat",
    token: false,
    steps: ["Connectors → Custom MCP Connector (an admin may need to add it for your workspace).", "Paste the URL above; Le Chat detects the sign-in and sends you to dabba to approve."],
  },
  {
    id: "warp",
    name: "Warp",
    group: "chat",
    token: true,
    steps: ["Settings → Agents → MCP servers → + Add.", "Paste the URL above (or the JSON below) and sign in on dabba in your browser."],
    snippets: (url, token) => [{ title: "Paste into Warp", code: json({ mcpServers: { [SERVER]: { url, ...(token ? { headers: bearer(token) } : {}) } } }) }],
  },

  // ─── Coding agents and editors ───
  {
    id: "claude-code",
    name: "Claude Code",
    group: "code",
    token: true,
    snippets: (url, token) => [
      { title: "Terminal", code: `claude mcp add --transport http ${SERVER} ${url}${token ? ` \\\n  --header "Authorization: Bearer ${token}"` : ""}` },
      ...(token ? [] : [{ title: "Then, inside Claude Code", code: "/mcp   # choose dabba → Authenticate, sign in on dabba" }]),
    ],
  },
  {
    id: "codex",
    name: "Codex (CLI, IDE, ChatGPT desktop)",
    group: "code",
    token: true,
    snippets: (url, token) =>
      token
        ? [
            { title: "~/.codex/config.toml", code: `[mcp_servers.${SERVER}]\nurl = "${url}"\nbearer_token_env_var = "DABBA_TOKEN"` },
            { title: "Your shell profile", code: `export DABBA_TOKEN="${token}"` },
          ]
        : [{ title: "Terminal", code: `codex mcp add ${SERVER} --url ${url}\ncodex mcp login ${SERVER}` }],
  },
  {
    id: "cursor",
    name: "Cursor",
    group: "code",
    token: true,
    link: (url, token) => `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER}&config=${encodeURIComponent(b64(JSON.stringify({ url, ...(token ? { headers: bearer(token) } : {}) })))}`,
    snippets: (url, token) => [{ title: "Or ~/.cursor/mcp.json", code: json({ mcpServers: { [SERVER]: { url, ...(token ? { headers: bearer(token) } : {}) } } }) }],
  },
  {
    id: "vscode",
    name: "VS Code (GitHub Copilot)",
    group: "code",
    token: true,
    link: (url, token) => {
      const config = JSON.stringify({ name: SERVER, type: "http", url, ...(token ? { headers: bearer(token) } : {}) });
      return `https://vscode.dev/redirect?url=${encodeURIComponent(`vscode:mcp/install?${encodeURIComponent(config)}`)}`;
    },
    snippets: (url, token) => [
      { title: "Or from a terminal", code: `code --add-mcp '${JSON.stringify({ name: SERVER, type: "http", url, ...(token ? { headers: bearer(token) } : {}) })}'` },
    ],
  },
  {
    id: "antigravity",
    name: "Google Antigravity (and its CLI)",
    group: "code",
    token: true,
    snippets: (url, token) => [
      { title: "Terminal", code: `agy mcp add --type http${token ? ` -H "Authorization: Bearer ${token}"` : ""} ${SERVER} ${url}` },
      { title: "Or ~/.gemini/config/mcp_config.json", code: json({ mcpServers: { [SERVER]: { serverUrl: url, ...(token ? { headers: bearer(token) } : {}) } } }) },
    ],
    note: "Gemini CLI users: Antigravity CLI replaced it in June 2026; the older command was gemini mcp add --transport http dabba <url>.",
  },
  {
    id: "zed",
    name: "Zed",
    group: "code",
    token: true,
    snippets: (url, token) => [{ title: "settings.json (or Settings → AI → MCP Servers → Add Remote Server)", code: json({ context_servers: { [SERVER]: { url, ...(token ? { headers: bearer(token) } : {}) } } }) }],
  },
  {
    id: "cline",
    name: "Cline",
    group: "code",
    token: true,
    snippets: (url, token) => [{ title: "Terminal", code: `cline mcp add ${SERVER} ${url} --transport http${token ? ` --header "Authorization: Bearer ${token}"` : ""} --yes` }],
  },
  {
    id: "roo",
    name: "Roo Code",
    group: "code",
    token: true,
    snippets: (url, token) => [{ title: ".roo/mcp.json", code: json({ mcpServers: { [SERVER]: { type: "streamable-http", url, headers: bearer(T(token)) } } }) }],
  },
  {
    id: "kilo",
    name: "Kilo Code",
    group: "code",
    token: false,
    snippets: (url) => [{ title: "~/.config/kilo/kilo.jsonc (sign-in starts automatically)", code: json({ mcp: { [SERVER]: { type: "remote", url } } }) }],
  },
  {
    id: "continue",
    name: "Continue",
    group: "code",
    token: false,
    snippets: (url) => [{ title: ".continue/mcpServers/dabba.yaml", code: `name: ${SERVER}\nversion: 0.0.1\nschema: v1\nmcpServers:\n  - name: ${SERVER}\n    type: streamable-http\n    url: ${url}` }],
  },
  {
    id: "kiro",
    name: "Kiro (was Amazon Q Developer)",
    group: "code",
    token: true,
    snippets: (url, token) => [{ title: "~/.kiro/settings/mcp.json", code: json({ mcpServers: { [SERVER]: { url, ...(token ? { headers: bearer(token) } : {}) } } }) }],
  },
  {
    id: "jetbrains",
    name: "JetBrains AI Assistant",
    group: "code",
    token: false,
    snippets: (url) => [{ title: "Settings → Tools → AI Assistant → MCP → Add → HTTP", code: json({ mcpServers: { [SERVER]: { url } } }) }],
  },
  {
    id: "goose",
    name: "Goose",
    group: "code",
    token: false,
    link: (url) => `goose://extension?url=${encodeURIComponent(url)}&type=streamable_http&id=${SERVER}&name=Dabba&description=${encodeURIComponent("Order food that fits your diet and allergies")}`,
  },
  {
    id: "lmstudio",
    name: "LM Studio",
    group: "code",
    token: true,
    link: (url, token) => `lmstudio://add_mcp?name=${SERVER}&config=${encodeURIComponent(b64(JSON.stringify({ url, ...(token ? { headers: bearer(token) } : {}) })))}`,
  },
  {
    id: "any",
    name: "Many at once (add-mcp)",
    group: "code",
    token: true,
    snippets: (url, token) => [
      {
        title: "Adds dabba to the agents you name (or --all for every one it knows: Claude Code, Codex, Cursor, VS Code, Zed, Cline, Goose, Kiro…)",
        code: `npx add-mcp ${url} -n ${SERVER} -g -y -a claude-code -a cursor -a vscode${token ? ` \\\n  --header "Authorization: Bearer ${token}"` : ""}`,
      },
    ],
  },

  // ─── Build your own ───
  {
    id: "responses",
    name: "OpenAI Responses API",
    group: "build",
    token: true,
    snippets: (url, token) => [
      { title: "A remote MCP tool in your request", code: json({ type: "mcp", server_label: SERVER, server_url: url, authorization: T(token), require_approval: "always" }) },
    ],
    note: "Keep require_approval on: the person should see each order before it's placed.",
  },
  {
    id: "agents-sdk",
    name: "OpenAI Agents SDK (Python)",
    group: "build",
    token: true,
    snippets: (url, token) => [
      {
        title: "Python",
        code: `from agents import Agent\nfrom agents.mcp import MCPServerStreamableHttp\n\ndabba = MCPServerStreamableHttp(params={\n    "url": "${url}",\n    "headers": {"Authorization": "Bearer ${T(token)}"},\n})\nagent = Agent(name="Food", mcp_servers=[dabba])`,
      },
    ],
  },
  {
    id: "stdio",
    name: "Clients that only run local servers",
    group: "build",
    token: true,
    snippets: (url, token) => [
      {
        title: "Any mcpServers config, through the mcp-remote bridge",
        code: json({ mcpServers: { [SERVER]: { command: "npx", args: ["-y", "mcp-remote", url, "--transport", "http-only", "--header", "Authorization:${AUTH_HEADER}"], env: { AUTH_HEADER: `Bearer ${T(token)}` } } } }),
      },
    ],
  },
  {
    id: "inspector",
    name: "MCP Inspector",
    group: "build",
    token: true,
    snippets: (url, token) => [{ title: "Terminal", code: `npx @modelcontextprotocol/inspector\n# Transport: Streamable HTTP\n# URL: ${url}\n# Header: Authorization: Bearer ${T(token)}` }],
  },
  {
    id: "curl",
    name: "Plain HTTP",
    group: "build",
    token: true,
    snippets: (url, token) => [
      {
        title: "curl",
        code: `curl -s ${url} \\\n  -H "authorization: Bearer ${T(token)}" \\\n  -H "content-type: application/json" \\\n  -H "accept: application/json, text/event-stream" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
      },
    ],
  },
];

export const ONE_CLICK = CLIENTS.filter((c) => c.link);
