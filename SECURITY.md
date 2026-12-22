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

## How it is tested

`pnpm redteam` runs the adversarial suite (`evals/redteam.ts`) against any deployment; the results are published on the app's Safety page.
