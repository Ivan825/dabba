import { describe, expect, it } from "vitest";
import { nextSpiceComfort } from "@/lib/commerce/preferences";

describe("learning spice comfort", () => {
  it.each([
    [undefined, 4, "too_hot", 3],
    [undefined, 4, "just_right", 4],
    [undefined, 2, "too_mild", 3],
    [undefined, 1, "too_hot", 1],
    [undefined, 5, "too_mild", 5],
    [4, 5, "too_hot", 4],
    [2, 5, "just_right", 4],
    [5, 3, "too_hot", 4],
  ] as const)("comfort %s, ate spice %s, said %s → %s", (current, level, verdict, expected) => {
    expect(nextSpiceComfort(current, level, verdict)).toBe(expected);
  });
});
