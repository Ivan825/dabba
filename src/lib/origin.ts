/**
 * Origin checks for /mcp. The MCP Streamable HTTP transport requires servers to validate the
 * Origin header, so a web page can't drive the server from someone's browser (DNS rebinding,
 * cross-site requests riding on a token a local tool holds).
 *
 * Allowed:
 *  - no Origin header: command-line, desktop and server-side clients (Claude Code, Cursor,
 *    claude.ai's connector backend) don't send one;
 *  - the server's own origin (the /dev/card host page);
 *  - loopback origins on any port, for developer tools running on the person's own machine
 *    (the MCP Inspector in direct mode);
 *  - anything listed in MCP_ALLOWED_ORIGINS (comma-separated, exact origins).
 * Everything else, including the opaque "null" origin of sandboxed frames, is refused with 403.
 */
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

function normalise(origin: string): string | null {
  try {
    const u = new URL(origin);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** The origin this request was addressed to, as the browser would see it. */
export function requestOrigin(req: Request): string {
  const u = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? u.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? u.host;
  return `${proto}://${host}`;
}

export function allowedOrigins(env = process.env.MCP_ALLOWED_ORIGINS): string[] {
  return (env ?? "")
    .split(",")
    .map((s) => normalise(s.trim()))
    .filter((s): s is string => !!s);
}

export function originAllowed(origin: string | null, own: string[], extra: string[] = allowedOrigins()): boolean {
  if (origin === null) return true;
  const o = normalise(origin);
  if (!o) return false; // "null", file:, chrome-extension:, garbage
  if (own.some((x) => normalise(x) === o)) return true;
  if (LOOPBACK.has(new URL(o).hostname)) return true;
  return extra.includes(o);
}

/** CORS headers for an allowed browser origin; none when there is no Origin. */
export function corsHeaders(origin: string | null): Record<string, string> {
  if (!origin) return {};
  return {
    "access-control-allow-origin": origin,
    vary: "Origin",
    "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id",
    "access-control-expose-headers": "www-authenticate, mcp-session-id, mcp-protocol-version, x-request-id",
    "access-control-max-age": "600",
  };
}

/**
 * Host header check for /mcp (DNS rebinding: a page on evil.example that resolves to this server
 * would arrive with Host: evil.example). Allowed: loopback on any port, APP_URL's host, the hosts
 * Vercel sets for this deployment, and MCP_ALLOWED_HOSTS. With none of those configured (a plain
 * local run) there is nothing to compare against, and only loopback rules apply.
 */
export function allowedHosts(env: NodeJS.ProcessEnv = process.env): string[] {
  const hosts = [env.APP_URL, env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL, ...(env.MCP_ALLOWED_HOSTS ?? "").split(",")]
    .map((h) => (h ?? "").trim())
    .filter(Boolean)
    .map((h) => {
      try {
        return new URL(h.includes("://") ? h : `https://${h}`).host.toLowerCase();
      } catch {
        return "";
      }
    })
    .filter(Boolean);
  return [...new Set(hosts)];
}

export function hostAllowed(host: string | null, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!host) return true;
  const h = host.toLowerCase();
  const name = h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.split(":")[0];
  if (LOOPBACK.has(name)) return true;
  const list = allowedHosts(env);
  if (!list.length) return true;
  return list.includes(h) || list.includes(name);
}
