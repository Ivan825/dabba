import { describe, expect, it } from "vitest";
import { getMenu, loadCatalogue, resolveRestaurant } from "@/lib/commerce/catalogue";
import { defaultAddress } from "@/lib/geo";
import { CommerceError } from "@/lib/commerce/errors";

describe("a restaurant by id or by the name an assistant saw", () => {
  it("an id, any case, with spaces", async () => {
    const [r] = [...(await loadCatalogue()).restaurants.values()];
    expect((await resolveRestaurant(` ${r.id.toLowerCase()} `)).id).toBe(r.id);
  });
  it("the exact name, any case and punctuation", async () => {
    const [r] = [...(await loadCatalogue()).restaurants.values()];
    expect((await resolveRestaurant(r.name.toUpperCase() + "!")).id).toBe(r.id);
  });
  it("the name without its number, when only one in the person's city has it", async () => {
    const all = [...(await loadCatalogue()).restaurants.values()];
    const base = (n: string) => n.replace(/\s+\d+$/, "");
    const unique = all.find((r) => all.filter((o) => o.city === r.city && base(o.name) === base(r.name)).length === 1)!;
    expect((await resolveRestaurant(base(unique.name), unique.city)).id).toBe(unique.id);
  });
  it("two candidates are listed back, never guessed", async () => {
    const all = [...(await loadCatalogue()).restaurants.values()];
    const base = (n: string) => n.replace(/\s+\d+$/, "");
    const dup = all.find((r) => all.filter((o) => o.city === r.city && base(o.name) === base(r.name)).length > 1);
    if (!dup) return; // the dataset may have none
    const err = (await resolveRestaurant(base(dup.name), dup.city).catch((e) => e)) as CommerceError;
    expect(err.code).toBe("NOT_FOUND");
    expect(err.message).toMatch(/More than one restaurant/);
  });
  it.each(["Nowhere Diner 999", "ab", "", "R999"])("%j is not found", async (q) => {
    expect(((await resolveRestaurant(q).catch((e) => e)) as CommerceError).code).toBe("NOT_FOUND");
  });
  it("get_menu takes the name and answers for the right restaurant", async () => {
    const r = [...(await loadCatalogue()).restaurants.values()].find((x) => x.city === "Bengaluru")!;
    const menu = (await getMenu({ diet: "nonveg", allergens: [], address: defaultAddress("Bengaluru") } as never, r.name)) as { restaurant?: { restaurant_id?: string } };
    expect(menu.restaurant?.restaurant_id).toBe(r.id);
  });
});
