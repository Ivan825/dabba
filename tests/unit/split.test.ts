import { describe, expect, it } from "vitest";
import { splitBill } from "@/lib/split";

describe("bill split", () => {
  it("adds up to exactly the total, shares differ by at most ₹1", () => {
    for (const [total, n] of [[1000, 3], [272, 2], [999, 7], [50, 20], [1, 4], [1234, 1]]) {
      const { shares } = splitBill(total, n);
      expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThanOrEqual(1);
      expect(shares).toHaveLength(n);
    }
    expect(splitBill(1000, 3)).toEqual({ each: 333, extra: 1, shares: [334, 333, 333] });
  });
});
