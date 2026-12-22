## What this changes

<!-- One or two sentences. Link the issue: Fixes #123 -->

## How I tested it

<!-- Which suites you ran, and anything you checked by hand -->

## Checklist

- [ ] `pnpm typecheck && pnpm lint && pnpm test` pass
- [ ] `pnpm redteam` stops every attack; `pnpm baselines` still scores do-nothing 0/40
- [ ] Safety rules changed only in `src/lib` (not only in a prompt or the UI)
- [ ] Tool names and `POST /api/eval/token` unchanged
- [ ] If this touches Genie's prompt or gates: `pnpm evals` re-run and `evals/RESULTS.md` updated
