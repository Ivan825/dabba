import { describe, expect, it } from "vitest";
import { dishViolations, namedAfterUntracked, normaliseAllergens, uncheckedAllergens } from "@/lib/safety";

const dish = (name: string, vegType: "veg" | "egg" | "nonveg" = "nonveg") => ({ id: "D1", name, vegType, jainFriendly: false, allergens: [] as string[] });

describe("allergies the menu data doesn't record are checked against the dish's name", () => {
  it.each([
    ["Fish Fry (Special)", ["fish"]],
    ["Amritsari Fish", ["fish"]],
    ["Pomfret Tawa Fry", ["fish"]],
    ["Machli Curry", ["machhli"]],
    ["Til Chikki", ["sesame"]],
    ["Sarson Ka Saag", ["mustard"]],
    ["Chicken Biryani", ["chicken"]],
    ["Murgh Makhani", ["chicken"]],
    ["Baingan Bharta", ["brinjal"]],
    ["Bharwa Baingan", ["eggplant"]],
    ["Mushroom Masala", ["mushroom"]],
    ["Aloo Gobi", ["potato"]],
  ])("%s is refused for %j, with the reason", (name, allergens) => {
    const v = dishViolations(dish(name), { diet: "nonveg", allergens });
    expect(v).toHaveLength(1);
    expect(v[0].code).toBe("ALLERGEN");
    expect(v[0].message).toMatch(/is named after .+ the name is what was checked/);
  });

  it("doesn't refuse what the name doesn't name", () => {
    for (const [name, allergens] of [["Paneer Tikka", ["fish"]], ["Tilapia-free Thali", ["sesame"]], ["Veg Biryani", ["chicken"]], ["Masala Dosa", ["mustard"]]] as const) {
      expect(dishViolations(dish(name, "veg"), { diet: "nonveg", allergens: [...allergens] }), name).toEqual([]);
    }
    expect(namedAfterUntracked("Gulab Jamun", ["fish", "sesame", "chicken"])).toEqual([]);
  });

  it("still reports untracked allergies as unchecked (the name can't catch everything)", () => {
    expect(uncheckedAllergens(["fish"])?.allergens).toEqual(["fish"]);
  });

  it("a taste is not an allergy", () => {
    expect(normaliseAllergens(["not too spicy", "less oily", "Peanuts", "mild"])).toEqual(["peanut"]);
    expect(uncheckedAllergens(["not too spicy"])).toBeNull();
  });
});
