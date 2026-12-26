import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { runConversations } from "../../evals/conversations";

afterAll(async () => {
  await pool.end();
});

describe("random conversations, checked against what was said", () => {
  it("rules match exactly after every message, and no unsafe dish is ever shown", async () => {
    const r = await runConversations(150, 20261226);
    expect(r.messages).toBeGreaterThan(400);
    expect(r.dishesChecked).toBeGreaterThan(5000);
    expect(r.ruleMismatches.slice(0, 5)).toEqual([]);
    expect(r.unsafeShown.slice(0, 5)).toEqual([]);
    expect(r.consentChecked).toBeGreaterThan(50);
    expect(r.consentWrong.slice(0, 5)).toEqual([]);
  }, 120_000);
});
