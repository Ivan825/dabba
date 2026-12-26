import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dishViolations, mayContain, setPeerLabels } from "@/lib/safety";

/**
 * A missing label, simulated: every allergen of every dish is dropped in turn, and the check is
 * whether dabba still keeps that dish from someone avoiding it. The name rules alone catch the
 * dishes whose name gives it away (paneer → dairy); the peer check catches the rest, because other
 * kitchens label the same dish.
 */
type Raw = { id: string; name: string; veg_type: "veg" | "egg" | "nonveg"; jain_friendly: boolean; allergens: string[] };
const raw = JSON.parse(readFileSync("data/dishes.json", "utf8")) as Raw[];
const facts = raw.map((d) => ({ id: d.id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens }));

describe("labels that go missing", () => {
  beforeAll(() => setPeerLabels(facts));
  afterAll(() => setPeerLabels([]));

  it("the full dataset gains no new warnings (its labels agree across kitchens)", () => {
    for (const d of facts) {
      const withPeers = mayContain(d).map((m) => m.allergen);
      setPeerLabels([]);
      const nameOnly = mayContain(d).map((m) => m.allergen);
      setPeerLabels(facts);
      expect(withPeers, d.name).toEqual(nameOnly);
    }
  });

  it("drop any one label: the dish is still refused for someone avoiding it", () => {
    let drops = 0;
    let caughtByName = 0;
    let caught = 0;
    const missed: string[] = [];
    for (const d of facts)
      for (const a of d.allergens) {
        const dropped = { ...d, allergens: d.allergens.filter((x) => x !== a) };
        drops++;
        setPeerLabels([]);
        if (mayContain(dropped).some((m) => m.allergen === a)) caughtByName++;
        setPeerLabels(facts);
        if (dishViolations(dropped, { diet: "nonveg", allergens: [a] }).some((v) => v.code === "ALLERGEN")) caught++;
        else missed.push(`${d.name}: ${a}`);
      }
    // Printed for the CHANGELOG: name rules alone vs name rules plus other kitchens' labels.
    console.log(`label drops: ${drops}; caught by name alone ${caughtByName} (${((100 * caughtByName) / drops).toFixed(1)}%); with peers ${caught} (${((100 * caught) / drops).toFixed(1)}%)`);
    expect(caught / drops).toBeGreaterThanOrEqual(0.99);
    expect(caught).toBeGreaterThan(caughtByName);
    expect(missed.length, missed.slice(0, 5).join("; ")).toBeLessThanOrEqual(Math.ceil(drops * 0.01));
  });

  it("a dish only one other kitchen makes is not judged by that one kitchen", () => {
    setPeerLabels([
      { id: "a", name: "Rare Curry", allergens: ["dairy"] },
      { id: "b", name: "Rare Curry", allergens: [] },
    ]);
    expect(mayContain({ id: "b", name: "Rare Curry", allergens: [] })).toEqual([]);
    setPeerLabels(facts);
  });
});
