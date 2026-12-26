import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scorePhrases } from "../../evals/phrases";

/** The frozen phrase sets stay fully read. Their first-run scores are recorded in the README. */
describe.each(["evals/phrases/set-2026-12-26.json", "evals/phrases/heldout-2026-12-26.json", "evals/phrases/regressions-2026-12-26-late.json", "evals/phrases/heldout-2026-12-27.json", "evals/phrases/heldout-2026-12-27b.json"])("%s", (file) => {
  it("every message is read exactly, with no false allergy block", () => {
    const r = scorePhrases(JSON.parse(readFileSync(file, "utf8")).cases);
    expect(r.misses).toEqual([]);
    expect(r.falseBlocks).toBe(0);
  });
});
