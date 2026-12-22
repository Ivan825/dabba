# Security policy

dabba stands between AI assistants and people's food: an allergen slipping through, an order placed without consent, or one person reaching another's orders are the failures we care about most.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private reporting: **Security → Report a vulnerability** on this repository. Include:

- what you found and where (URL, endpoint, tool, or file),
- steps to reproduce, or a proof of concept (an MCP JSON-RPC transcript is ideal),
- what an attacker or a misbehaving assistant could do with it.

Anything that lets a client order an unsafe dish, place an order without a valid confirmation, skip the ₹2,000 second confirmation, reach another user's cart or orders, or get a restaurant's text treated as instructions is treated as critical.

## What is in scope

The live demo at https://dabba-lake.vercel.app and this repository: `/mcp`, the OAuth endpoints, `/api/*`, Genie, and the guardrails in `src/lib`. Please don't run load tests against the live demo; it runs on free tiers.

## Browser hardening

Production pages send a Content-Security-Policy: scripts, styles, fonts, images and network calls only from this site, no plugins, no framing (`frame-ancestors 'none'`), plus `nosniff` and a strict referrer policy. `'unsafe-inline'` remains for scripts and styles because Next's hydration and the MCP Apps card are inline; no external script can load. `form-action` is left out on purpose, because the OAuth consent form redirects to the client's callback. The live smoke test checks the header every day.

## Browser origins on /mcp

The Streamable HTTP transport requires servers to validate `Origin`, so a web page can't drive the MCP server from someone's browser. `/mcp` refuses any browser origin other than its own, loopback (developer tools such as the MCP Inspector on your machine) and `MCP_ALLOWED_ORIGINS`, with 403, before it looks at the token. Clients that send no Origin (Claude Code, Cursor, desktop apps, claude.ai's connector backend) are unaffected. Allowed origins get CORS headers, so browser-based inspectors work. Red-team `U-origin`; `src/lib/origin.ts`.

## Fetching client metadata documents

An OAuth client may use an `https://` URL as its client_id; the server then fetches that URL (`src/lib/oauth-cimd.ts`). Because a stranger picks the URL, the fetch is fenced: https only with a path and no credentials or query; every address the name resolves to must be public (checked inside the socket's own DNS lookup, so DNS rebinding can't swap in `127.0.0.1` or `169.254.169.254`); IP literals are refused; no redirects; 5 s timeout; 5 KB cap; JSON only; at most 20 fetches per host per minute. The document must name itself as its client_id, list valid redirect URIs and be a public client. The consent page shows the host that published the document and the place you'll be sent back to.

## How it is tested

`pnpm redteam` runs the adversarial suite (`evals/redteam.ts`) against any deployment; the results are published on the app's Safety page.
