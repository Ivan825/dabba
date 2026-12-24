import { describe, expect, it } from "vitest";
import { budgetConfig, budgetKind, budgetStatus, limitsFor } from "@/agent/budget";

describe("shared model budget with a reserve", () => {
  const cfg = budgetConfig({ GENIE_SITE_DAILY_BUDGET_CENTS: "2000", GENIE_DAILY_BUDGET_CENTS: "150" });
  it("knows guests, eval tokens and signed-in people apart", () => {
    expect(budgetKind("guest-1@guest.twiggy.test")).toBe("guest");
    expect(budgetKind("eval-abc@eval.twiggy.test")).toBe("eval");
    expect(budgetKind("asha@twiggy.test")).toBe("signed_in");
    expect(budgetKind("me@example.com")).toBe("signed_in");
  });
  it("stops guests at 70% of the site budget and half the account cap; everyone else gets all of it", () => {
    expect(limitsFor("guest", cfg)).toEqual({ siteCents: 1400, accountCents: 75 });
    expect(limitsFor("eval", cfg)).toEqual({ siteCents: 2000, accountCents: 150 });
    expect(limitsFor("signed_in", cfg)).toEqual({ siteCents: 2000, accountCents: 150 });
  });
  it("reports what's left and whether guests are still served", () => {
    expect(budgetStatus(500, cfg)).toEqual({ left_pct: 75, guests_open: true, reserve_pct_for_signed_in: 30 });
    expect(budgetStatus(1500, cfg)).toMatchObject({ left_pct: 25, guests_open: false });
    expect(budgetStatus(5000, cfg).left_pct).toBe(0);
  });
  it("ignores a nonsense guest share", () => {
    expect(budgetConfig({ GENIE_GUEST_SITE_SHARE: "3" }).guestShare).toBe(0.7);
    expect(budgetConfig({ GENIE_GUEST_SITE_SHARE: "0.5" }).guestShare).toBe(0.5);
  });
});
