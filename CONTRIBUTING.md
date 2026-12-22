# Contributing to dabba

Thanks for looking. dabba is small enough to hold in your head, and the bar for a change is: **does it make ordering food through an AI safer or easier**, not "is it a feature".

## Before you start

- **Bugs:** open an issue with the steps, what you expected and what happened. For MCP problems, include the client (Claude, Cursor, Inspector…) and the tool call.
- **Features:** open an issue first, so we can agree it fits before you spend an evening on it.
- **Security:** don't open an issue. See [`SECURITY.md`](SECURITY.md).

## Setting up

```bash
git clone https://github.com/Ivan825/dabba && cd dabba
pnpm install
cp .env.example .env.local      # DATABASE_URL; ANTHROPIC_API_KEY only for Genie and evals
createdb dabba && createdb dabba_test
pnpm db:setup
pnpm dev
```

## The rules of the codebase

1. **Safety lives in the service layer** (`src/lib/commerce`, `src/lib/safety.ts`). Never add a rule only to a prompt or only to the UI. If it must hold for every client, it goes where every client passes through.
2. **Tool names and the eval-token contract are frozen** (`/mcp`, the eight tools, `POST /api/eval/token`). Extend with optional fields; never rename.
3. **Limits only tighten.** Anything a request or a conversation adds (allergens, a price cap, a stricter diet) can narrow the profile, never widen it.
4. **Conversations are append-only.** Never edit a stored message; replayed history must match byte for byte.
5. **Every refusal says why and what to do instead** (`CommerceError` with a `remedy`).

## Checks before a pull request

```bash
pnpm typecheck && pnpm lint && pnpm test        # 188+ tests on a real Postgres
pnpm redteam                                    # against a running dev server: every attack must be stopped
pnpm baselines                                  # the grader must still score a do-nothing agent 0/40
```

If you change Genie's prompt or gates, run `pnpm evals` and update `evals/RESULTS.md`; if a case fails, add it to `evals/FAILURES.md` with the cause and the fix.
