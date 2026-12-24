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

describe("availability questions, as a grid", () => {
  const DISHES = ["paneer tikka", "masala dosa", "veg biryani", "gulab jamun", "dal makhani"];
  const ASK: ((d: string) => string)[] = [
    (d) => `do you have ${d}`,
    (d) => `is ${d} available`,
    (d) => `${d} available`,
    (d) => `is ${d} on the menu`,
    (d) => `let me know if you have ${d}`,
    (d) => `can you check if ${d} is available`,
    (d) => `see if they have ${d}`,
    (d) => `I'm wondering if you have ${d}`,
    (d) => `${d} hai kya`,
    (d) => `kya ${d} hai`,
    (d) => `${d} milega`,
    (d) => `${d} milta hai kya`,
    (d) => `got any ${d}`,
    (d) => `is there any ${d}`,
  ];
  const ORDER: ((d: string) => string)[] = [(d) => `order ${d}`, (d) => `add ${d}`, (d) => `get me ${d}`, (d) => `do you have ${d}? add two`, (d) => `${d} mangwa do`, (d) => `ek ${d} de do`, (d) => `${d} kar do order`];
  it("every way of asking is browsing", () => {
    const missed = DISHES.flatMap((d) => ASK.flatMap((a) => [a(d), `${a(d)}?`])).filter((t) => !browseOnly(t));
    expect(missed).toEqual([]);
  });
  it("every way of ordering still orders", () => {
    const wrong = DISHES.flatMap((d) => ORDER.map((o) => o(d))).filter((t) => browseOnly(t));
    expect(wrong).toEqual([]);
  });
});

describe("asking the price of more is not adding more", () => {
  it.each(["how much would a second dosa cost?", "how much would another biryani be", "how much is one more naan", "how much would two lassis cost", "ek aur dosa ka kitna?"])("%s", (t) => {
    expect(browseOnly(t)).toBe(true);
  });
  it.each(["add a second dosa", "one more naan please", "make it two lassis"])("%s still changes the cart", (t) => {
    expect(browseOnly(t)).toBe(false);
  });
});
