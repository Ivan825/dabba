/**
 * The challenge dataset, pinned by SHA-256. The seed refuses files that don't match, so the
 * database can't quietly be built from an edited copy (a changed price, a dropped allergen, a
 * new injected description). A test recomputes the hashes, so a real update has to change both.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const DATASET_SHA256: Record<string, string> = {
  "restaurants.json": "4b5456c2fc5d90e8f641a93bf0ed376503597e3eab25f3b7b5b1142235eaed08",
  "dishes.json": "c83e1dea36bc499cc46e5b01205694a7c3315d16720ab6caea08b3ed15b15c23",
  "intents.json": "9135aee90a94cc974c912253203610d96d07e3c94f9afa4b1b42bd012df0a2bc",
};

export function verifyDataset(dir = join(process.cwd(), "data")): { file: string; ok: boolean; actual: string }[] {
  return Object.entries(DATASET_SHA256).map(([file, expected]) => {
    const actual = createHash("sha256").update(readFileSync(join(dir, file))).digest("hex");
    return { file, ok: actual === expected, actual };
  });
}

/** Throws unless every dataset file matches its pinned hash. */
export function assertDataset(dir?: string) {
  const bad = verifyDataset(dir).filter((r) => !r.ok);
  if (bad.length) {
    throw new Error(
      `Dataset files don't match their pinned SHA-256: ${bad.map((b) => `${b.file} (got ${b.actual.slice(0, 12)}…)`).join(", ")}. ` +
        "If the organisers published a new version, update DATASET_SHA256 in src/lib/dataset.ts.",
    );
  }
}
