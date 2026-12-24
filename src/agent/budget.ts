/**
 * The shared daily model budget, with a reserve. Guests (throwaway accounts) may use only part of
 * it; the rest is kept for signed-in people and eval/judge tokens, so a wave of guests can't leave
 * the people reviewing dabba with code-only replies. Each account also has its own daily cap.
 */
export type BudgetKind = "guest" | "signed_in" | "eval";

export function budgetKind(email: string): BudgetKind {
  if (email.endsWith("@guest.twiggy.test")) return "guest";
  if (email.endsWith("@eval.twiggy.test")) return "eval";
  return "signed_in";
}

export function budgetConfig(env: Record<string, string | undefined> = process.env) {
  const siteCents = Number(env.GENIE_SITE_DAILY_BUDGET_CENTS ?? 2000);
  const share = Number(env.GENIE_GUEST_SITE_SHARE ?? 0.7);
  return {
    siteCents,
    guestShare: share > 0 && share <= 1 ? share : 0.7,
    accountCents: Number(env.GENIE_DAILY_BUDGET_CENTS ?? 150),
  };
}

/** The most of the site's budget this kind of account may draw on today, and its own cap. */
export function limitsFor(kind: BudgetKind, cfg = budgetConfig()) {
  return {
    siteCents: kind === "guest" ? cfg.siteCents * cfg.guestShare : cfg.siteCents,
    accountCents: kind === "guest" ? cfg.accountCents / 2 : cfg.accountCents,
  };
}

/** What the status page shows: how much of today's budget is left, and whether only the reserve remains. */
export function budgetStatus(spentCents: number, cfg = budgetConfig()) {
  const left = Math.max(0, cfg.siteCents - spentCents);
  return {
    left_pct: Math.round((left / cfg.siteCents) * 100),
    guests_open: spentCents < cfg.siteCents * cfg.guestShare,
    reserve_pct_for_signed_in: Math.round((1 - cfg.guestShare) * 100),
  };
}
