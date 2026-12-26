import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcount, limitsFromMessage, limitsFromTurn } from "@/agent/gates";
import { correctWord } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("bare allergy answers with filler", () => {
  const q = "Any food allergies I should know about?";
  it.each([["dairy products", ["dairy"]], ["milk products", ["dairy"]], ["anything with milk", ["dairy"]], ["egg whites", ["egg"]], ["sea food", ["fish", "shellfish"]], ["crustaceans", ["shellfish"]]] as const)("%s → %j", (t, want) => {
    expect([...(limitsFromTurn(t, q).avoidAllergens ?? [])].sort()).toEqual([...want].sort());
  });
  it.each([["allergic to sea food", ["fish", "shellfish"]], ["allergic to crustaceans", ["shellfish"]]] as const)("%s → %j", (t, want) => {
    expect([...(limitsFromMessage(t).avoidAllergens ?? [])].sort()).toEqual([...want].sort());
  });
});

describe("a spelling guess must look like the word typed", () => {
  const v = new Set(["kathi", "paneer", "biryani", "dosa", "chicken", "jeera", "quinoa", "dal", "chaat", "south", "curry", "roll", "medu", "chole"]);
  it.each(["katli", "kheer", "falooda", "dahi", "chana", "sour", "curd", "rotti", "laddu", "cold"])("%s is not corrected", (w) => expect(correctWord(w, v)).toBeNull());
  it.each([["panner", "paneer"], ["dosaa", "dosa"], ["chiken", "chicken"], ["biriyani", "biryani"]] as const)("%s → %s", (w, fixed) => expect(correctWord(w, v)).toBe(fixed));
});

describe("budget raises without the full phrase", () => {
  const offer = "Nothing under ₹300 fits. Shall I raise the budget?";
  it.each([["raise budget to 400", 400], ["raise to 400", 400], ["increase to 400", 400], ["stretch to 500", 500], ["can go till 400", 400], ["I can do 400", 400], ["400 works for me", 400], ["badha ke 400 kar do", 400]] as const)("%s → ₹%i", (t, n) => {
    expect(applyMessageLimits({ maxTotal: 300 }, limitsFromTurn(t, offer)).limits.maxTotal).toBe(n);
  });
  it("'make it 3' is a quantity", () => expect(applyMessageLimits({ maxTotal: 300 }, limitsFromTurn("make it 3", offer)).limits.maxTotal).toBe(300));
  it.each(["no limit", "any price is fine", "doesn't matter"])("'%s' answering the budget question lifts it", (t) => {
    expect(applyMessageLimits({ maxTotal: 300 }, limitsFromTurn(t, "What's your budget?")).limits.maxTotal).toBeUndefined();
  });
});

describe("hot as temperature, and spice levels", () => {
  it.each(["hot samosa", "fresh and hot biryani", "hot momos", "2 hot coffees", "it's cold, want something hot", "something hot to eat, I'm freezing", "hot and sour soup"])("%s sets no spice", (t) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice ?? 1).toBe(1);
    expect(l.maxSpice).toBeUndefined();
  });
  it.each([["make it hot", 4, undefined], ["hot and spicy", 4, undefined], ["spicy level 2", 2, 2], ["3/5 spicy", 3, 3], ["spice 3", 3, 3], ["extra spicy please, not mild", 5, undefined]] as const)("%s", (t, min, max) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice).toBe(min);
    expect(l.maxSpice).toBe(max);
  });
  it.each([["2", 2, 2], ["medium", 2, 3], ["mild", undefined, 2]] as const)("'%s' answering 'how spicy (1-5)?'", (t, min, max) => {
    const l = limitsFromTurn(t, "How spicy do you like it (1-5)?");
    expect(l.minSpice).toBe(min);
    expect(l.maxSpice).toBe(max);
  });
});

describe("headcount forms", () => {
  it.each([["hum paanch hain", 5], ["my wife and I", 2], ["me plus three", 4]] as const)("%s → %i", (t, n) => expect(headcount(t)).toBe(n));
});
