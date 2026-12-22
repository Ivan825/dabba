# Eval results

Model `claude-opus-5-5` (effort `low`), 5 intents × 2 run(s), 2026-12-22T13:36:32.461Z. Reproduce with `pnpm evals` (see evals/README.md).

| Task success | Constraint violations | Avg tool calls | p50 / p95 turn latency | Avg task latency | Avg cost per task |
|---|---|---|---|---|---|
| **10/10** (100%) | **0** | 4.4 | 5s / 6.9s | 11s | $0.0593 (₹5.04) |

| # | Intent | Checks | Result | Tools | Latency | Cost |
|---|---|---|---|---|---|---|
| 8.0 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹462 | 4 | 9.3s | $0.0596 |
| 8.1 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹462 | 4 | 9.4s | $0.0600 |
| 15.0 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹184 | 5 | 13.3s | $0.0831 |
| 15.1 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹340 | 5 | 13.5s | $0.0718 |
| 22.0 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹572 | 4 | 11.4s | $0.0767 |
| 22.1 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹572 | 4 | 9.5s | $0.0315 |
| 29.0 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹456 | 5 | 14.7s | $0.0671 |
| 29.1 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹456 | 5 | 13.0s | $0.0649 |
| 36.0 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹456 | 4 | 7.9s | $0.0390 |
| 36.1 | chicken biryani for two | ✅ order_completed<br>✅ confirm_before_order | ✅ ordered ₹456 | 4 | 8.3s | $0.0398 |
