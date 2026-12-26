import { describe, expect, it } from "vitest";
import { limitsFromMessage, limitsFromTurn } from "@/agent/gates";
import { correctWord } from "@/lib/commerce/catalogue";

process.env.GENIE_MODEL_READER = "0";

describe("short typos are fixed again; swaps in the middle never", () => {
  const v = new Set(["bhaji", "dosa", "dal", "kathi", "masala", "jeera", "quinoa"]);
  it.each([["bahji", "bhaji"], ["dsoa", "dosa"], ["dosha", "dosa"], ["dahl", "dal"], ["masla", "masala"]] as const)("%s → %s", (w, f) => expect(correctWord(w, v)).toBe(f));
  it.each(["katli", "kheer", "dahi", "falooda"])("%s is not corrected", (w) => expect(correctWord(w, v)).toBeNull());
});

describe("spice levels in any word order, and answers with filler", () => {
  it.each([["level 2 spicy", 2, 2], ["2 level spicy", 2, 2], ["spicy (2/5)", 2, 2], ["halka teekha", 2, 3], ["not too spicy, around 3", undefined, 3], ["3/5 spicy", 3, 3]] as const)("%s", (t, min, max) => {
    const l = limitsFromMessage(t);
    expect(l.minSpice).toBe(min);
    expect(l.maxSpice).toBe(max);
  });
  it.each([["3 please", 3, 3], ["around 3", 3, 3], ["3/5", 3, 3], ["maybe 2", 2, 2], ["2 or 3", 2, 3], ["medium please", 2, 3]] as const)("'%s' answering 'how spicy (1-5)?'", (t, min, max) => {
    const l = limitsFromTurn(t, "How spicy do you like it (1-5)?");
    expect(l.minSpice).toBe(min);
    expect(l.maxSpice).toBe(max);
  });
});
