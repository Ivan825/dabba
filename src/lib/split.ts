/**
 * Split a whole-rupee total between n people so the shares add up to exactly the total: everyone
 * pays the same, and the leftover rupees (fewer than n) go one each to the first few.
 */
export function splitBill(total: number, n: number): { each: number; extra: number; shares: number[] } {
  const people = Math.max(1, Math.floor(n));
  const each = Math.floor(total / people);
  const extra = total - each * people;
  return { each, extra, shares: Array.from({ length: people }, (_, i) => each + (i < extra ? 1 : 0)) };
}
