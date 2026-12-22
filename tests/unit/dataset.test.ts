import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DATASET_SHA256, assertDataset, verifyDataset } from "@/lib/dataset";

describe("the challenge dataset is pinned", () => {
  it("matches the pinned hashes", () => {
    expect(verifyDataset().every((r) => r.ok)).toBe(true);
    expect(() => assertDataset()).not.toThrow();
  });

  it("refuses a copy with one byte changed", () => {
    const dir = mkdtempSync(join(tmpdir(), "dabba-data-"));
    for (const f of Object.keys(DATASET_SHA256)) writeFileSync(join(dir, f), readFileSync(join("data", f)));
    const dishes = readFileSync(join(dir, "dishes.json"), "utf8").replace('"peanut"', '"peanuts"');
    writeFileSync(join(dir, "dishes.json"), dishes);
    expect(() => assertDataset(dir)).toThrow(/dishes\.json/);
  });
});
