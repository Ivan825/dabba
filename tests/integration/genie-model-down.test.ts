import { afterAll, describe, expect, it } from "vitest";
import { runGenieTurn, type GenieEvent } from "@/agent/genie";
import { dishCardsFrom } from "@/lib/dish-cards";
import { db, pool, schema } from "@/db";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

// The model can't be reached (here: nothing listens on the address). No API key or network is needed.
process.env.ANTHROPIC_BASE_URL = "http://127.0.0.1:9";
process.env.ANTHROPIC_API_KEY ??= "test-key-not-used";
// Budgets far away, so the turn reaches the model (and fails there) instead of stopping at a cap.
process.env.GENIE_SITE_DAILY_BUDGET_CENTS = "100000000";
process.env.GENIE_DAILY_BUDGET_CENTS = "100000000";

describe("when the model is down, the code-written answer stands on its own", () => {
  it("answers from the database, with none of the checks meant for the model's replies", async () => {
    const [u] = await db.insert(schema.users).values({ email: `down-${crypto.randomUUID()}@test.local`, name: "D", diet: "veg", allergens: ["peanut"], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const events: GenieEvent[] = [];
    const r = await runGenieTurn({ actor: (await loadActor(u.id))!, userText: "something spicy under 300", emit: (e) => events.push(e) });
    expect(r.text).toMatch(/₹\d+/); // real dishes and prices from search, written by code
    expect(r.text).toMatch(/can.?t be reached/); // the model-failure path, not a budget stop
    const notices = events.filter((e) => e.type === "notice").map((e) => (e as { message: string }).message);
    expect(notices.filter((m) => /^(Check|Correction|Note|Heads up)/.test(m))).toEqual([]);
    // The search is shown like any search, so the chat can draw dish cards with Add from it.
    const shown = events.find((e) => e.type === "tool_result" && e.name === "search_restaurants") as { ok: boolean; result: { restaurants: { top_dishes: { dish_id: string; allergens: string[] }[] }[] } } | undefined;
    expect(shown?.ok).toBe(true);
    expect(dishCardsFrom([{ name: "search_restaurants", ok: true, result: shown!.result }]).length).toBeGreaterThan(0);
    for (const r of shown!.result.restaurants) for (const d of r.top_dishes) expect(d.allergens).not.toContain("peanut");
    expect(r.text).toMatch(/Tap Add on a card/);
  }, 60_000);
});
