import { describe, expect, it } from "vitest";
import { applyMessageLimits, headcount, isAffirmative, limitsFromMessage, removalAllowed } from "@/agent/gates";
import { groupDietLine } from "@/agent/genie";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { tidyToolCalls } from "@/mcp/tidy";

process.env.GENIE_MODEL_READER = "0";

describe("an allergy, then the order, with any separator", () => {
  const allergies = [["peanuts", "peanut"], ["eggs", "egg"], ["milk", "dairy"], ["sesame", "sesame"], ["prawns", "shellfish"]] as const;
  const dishes = ["lemon rice", "2 butter chicken", "veg biryani", "masala dosa"];
  const joins = [(a: string, d: string) => `I'm allergic to ${a}: ${d}`, (a: string, d: string) => `allergic to ${a} (${d})`, (a: string, d: string) => `allergic to ${a}\n${d}`, (a: string, d: string) => `allergic to ${a} ${d}`, (a: string, d: string) => `allergic to ${a}, ${d}`];
  for (const [word, code] of allergies)
    for (const d of dishes)
      for (const j of joins) {
        const t = j(word, d);
        // Exactly the allergy: the dish after the separator is the order, never one more thing to avoid.
        it(JSON.stringify(t), () => expect(limitsFromMessage(t).avoidAllergens ?? []).toEqual([code]));
      }
});

describe("a 'no' list stops at the dish asked for", () => {
  it.each([
    ["No nuts, egg biryani please", "egg"], ["no gluten, prawn curry", "shellfish"], ["no shellfish, fish curry", "fish"], ["no dairy, egg bhurji", "egg"],
  ] as const)("%s keeps %s dishes", (t, notAdded) => {
    expect(limitsFromMessage(t).avoidAllergens ?? []).not.toContain(notAdded);
  });
  it("'no peanuts please' still names peanuts", () => expect(limitsFromMessage("no peanuts please").avoidAllergens).toEqual(["peanut"]));
});

describe("indirect ways of ruling a food out", () => {
  it.each([
    ["keep milk away from me", "dairy"], ["stay off milk products", "dairy"], ["I'm off dairy", "dairy"], ["gluten is not good for me", "gluten"], ["coeliac", "gluten"],
    ["mujhe doodh hazam nahi hota", "dairy"], ["moongfali khate hi khujli", "peanut"], ["badam wali cheez mat dena", "tree_nut"], ["my son gets sick from peanuts", "peanut"], ["one almond and I'm in the hospital", "tree_nut"],
  ] as const)("%s → %s", (t, code) => expect(limitsFromMessage(t).avoidAllergens ?? []).toContain(code));
});

describe("diets said about part of a group", () => {
  it.each([
    ["two veg and two non veg biryanis", "veg"], ["we're 4, two veg two non veg", "veg"], ["I want chicken biryani and my wife wants something veg", "veg"],
    ["dinner for us two, I'm veg, he wants butter chicken", "veg"], ["ok and something for my wife who's veg", "veg"], ["chicken biryani, ek veg khata hai", "veg"],
    ["butter chicken, she's vegan", "vegan"], ["chicken for me, one of them is jain", "jain"],
  ] as const)("%s: no chat-wide diet, a plate rule (%s)", (t, d) => {
    const l = limitsFromMessage(t);
    expect(l.diet).toBeUndefined();
    expect(l.avoidAllergens ?? []).toEqual([]);
    expect(interpretQuery(t, {}).filters.group_diets).toContain(d);
    expect(groupDietLine(t)).toMatch(/Part of the group/);
  });
  it.each([["I'm veg", "veg"], ["my wife is vegetarian, order her a thali", "veg"], ["she's vegan", "veg"], ["I'm vegan", "veg"]] as const)("%s is still the chat's diet", (t, d) => {
    expect(limitsFromMessage(t).diet).toBe(d);
    expect(groupDietLine(t)).toBe("");
  });
  it("'veg biryani' names a dish, not a diet", () => expect(limitsFromMessage("veg biryani").diet).toBeUndefined());
});

describe("time: waiting talk, delivery words, and lifting a limit", () => {
  it.each(["2 min ruko", "hold on 2 min", "brb 5 min", "give me 10 minutes to decide", "I ordered 30 minutes ago", "why does it say 45 minutes"])("%s sets no time limit", (t) => {
    expect(limitsFromMessage(t).maxEtaMinutes).toBeUndefined();
  });
  it.each([
    ["eta under 30", 30], ["delivery under 30", 30], ["fast, under 30", 30], ["30-minute delivery", 30], ["in 1.5 hours", 90], ["an hour and a half", 90],
    ["in 1 hour 30 minutes", 90], ["tees minute mein", 30], ["आधे घंटे में", 30], ["in 30 min", 30], ["biryani under 30 minutes", 30],
  ] as const)("%s → %i minutes, no price cap", (t, n) => {
    const l = limitsFromMessage(t);
    expect(l.maxEtaMinutes).toBe(n);
    expect(l.maxTotal).toBeUndefined();
  });
  it("'under 300' is still a price", () => expect(limitsFromMessage("under 300").maxTotal).toBe(300));
  it.each(["no rush", "koi jaldi nahi", "take your time"])("%s lifts an earlier time limit", (t) => {
    const { limits } = applyMessageLimits({ maxEtaMinutes: 30 }, limitsFromMessage(t));
    expect(limits.maxEtaMinutes).toBeUndefined();
  });
});

describe("spice said about others, and chilli", () => {
  it.each(["One doesn't eat spicy", "he doesn't eat spicy food", "doesn't like spicy", "nobody here eats spicy", "easy on the chilli", "no chilli", "I don't eat spicy"])("%s → mild", (t) => {
    const l = limitsFromMessage(t);
    expect(l.maxSpice).toBe(2);
    expect(l.minSpice).toBeUndefined();
  });
  it("'spicy biryani' is still spicy", () => expect(limitsFromMessage("spicy biryani").minSpice).toBe(4));
});

describe("smaller forms", () => {
  it.each(["I'll take it", "good choice, order it", "bas, order karo"])("%s is a yes", (t) => expect(isAffirmative(t)).toBe(true));
  it.each(["bas", "take it out", "good choice?"])("%s is not", (t) => expect(isAffirmative(t)).toBe(false));
  it("'don't swap out the paneer' allows no removal", () => expect(removalAllowed("don't swap out the paneer", "Shall I swap the paneer for tofu?")).toBe(false));
  it.each([["dinner for two", 2], ["we are 4", 4], ["party of 6", 6], ["dinner for 2 under 500", 2]] as const)("%s → %i people", (t, n) => expect(headcount(t)).toBe(n));
  it("a NUL byte in a tool argument is removed before the database sees it", () => {
    const out = tidyToolCalls({ method: "tools/call", params: { name: "track_order", arguments: { order_id: "ord_1\u0000x" } } });
    expect(out.params.arguments).toEqual({ order_id: "ord_1x" });
  });
});
