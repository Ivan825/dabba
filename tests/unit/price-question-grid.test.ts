import { describe, expect, it } from "vitest";
import { browseOnly, limitsFromTurn, priceQuestion } from "@/agent/gates";

/**
 * A question about the cart's price is not a new limit. Grid: ways of naming the cart × ways of
 * comparing × amount forms. A search-shaped question ("anything under 300?") still caps.
 */
const SUBJECTS = ["that", "it", "this", "the total", "my bill", "my order", "the cart", "everything"];
const COMPARE = ["under", "below", "less than", "within", "over", "more than"];
const AMOUNTS = ["250", "₹250", "rs 250"];
const LEADS = ["is", "will", "would"];

describe("price questions about the cart don't set a limit", () => {
  const rows = LEADS.flatMap((l) => SUBJECTS.flatMap((s) => COMPARE.flatMap((c) => AMOUNTS.map((a) => `${l} ${s} ${l === "is" ? "" : "be "}${c} ${a}?`.replace(/\s+/g, " ")))));
  it(`all ${rows.length} questions are recognised and set no cap`, () => {
    const wrong = rows.filter((t) => priceQuestion(t) !== 250 || limitsFromTurn(t, "").maxTotal != null);
    expect(wrong).toEqual([]);
  });
  it("Hinglish questions too", () => {
    for (const t of ["kya ye 250 se kam hai?", "total 300 ke andar hai kya", "kya bill 500 tak aayega?"]) {
      expect(priceQuestion(t), t).toBeDefined();
      expect(limitsFromTurn(t, "").maxTotal, t).toBeUndefined();
    }
  });
  it("requests and search questions still cap", () => {
    for (const [t, n] of [["anything under 300?", 300], ["any biryani under ₹250?", 250], ["biryani under 300", 300], ["keep it under 250", 250], ["make it under 300 please", 300], ["can you find something within 400?", 400]] as const) {
      expect(priceQuestion(t), t).toBeUndefined();
      expect(limitsFromTurn(t, "").maxTotal, t).toBe(n);
    }
  });
});

describe("asking what's available is browsing, not ordering", () => {
  it.each(["do you have paneer tikka?", "is paneer tikka available?", "got any biryani?", "is there any jain dessert", "paneer milega?", "do they serve masala dosa"])("%s", (t) => {
    expect(browseOnly(t)).toBe(true);
  });
  it.each(["do you have paneer tikka? add two", "order a paneer tikka", "is there any jain dessert? order it"])("%s still orders", (t) => {
    expect(browseOnly(t)).toBe(false);
  });
});
