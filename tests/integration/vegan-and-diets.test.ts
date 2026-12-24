import { afterAll, describe, expect, it } from "vitest";
import { db, pool, schema } from "@/db";
import { limitsFromMessage } from "@/agent/gates";
import { POST as evalToken } from "@/app/api/eval/token/route";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { addGroupItem, createGroup } from "@/lib/commerce/groups";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { CommerceError } from "@/lib/commerce/errors";

afterAll(async () => {
  await pool.end();
});

describe("diets as people say them", () => {
  it.each([
    ["I'm vegan", { avoidAllergens: ["dairy"], diet: "veg" }],
    ["plant-based options", { avoidAllergens: ["dairy"], diet: "veg" }],
    ["I don't eat meat", { diet: "veg" }],
    ["I don't eat non-veg", { diet: "veg" }],
    ["no meat please", { diet: "veg" }],
    ["meat nahi khata", { diet: "veg" }],
    ["I only eat eggs and veg", { diet: "eggetarian" }],
    ["I used to be vegetarian", {}],
    ["is it veg?", {}],
    ["is the biryani veg", {}],
    ["non veg food please", {}],
  ] as const)("%s", (t, want) => expect(limitsFromMessage(t)).toEqual(want));
});

describe("vegan as a profile", () => {
  it("the evaluation endpoint takes diet 'vegan' as veg with no dairy", async () => {
    const res = await evalToken(new Request("http://localhost/api/eval/token", { method: "POST", body: JSON.stringify({ diet: "vegan", city: "Mumbai" }) }));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { profile: unknown }).profile).toMatchObject({ diet: "veg", allergens: ["dairy"] });
  });

  it("a vegan guest in a group order can't add paneer (it used to fall back to non-veg)", async () => {
    const [u] = await db.insert(schema.users).values({ email: `grp-${crypto.randomUUID()}@test.local`, name: "H", diet: "nonveg", allergens: [], address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const host = (await loadActor(u.id))!;
    const cat = await loadCatalogue();
    const r = [...cat.restaurants.values()].find((x) => x.city === "Bengaluru" && x.isOpen && (cat.dishesByRestaurant.get(x.id) ?? []).some((d) => d.vegType === "veg" && d.allergens.includes("dairy")))!;
    const paneer = cat.dishesByRestaurant.get(r.id)!.find((d) => d.vegType === "veg" && d.allergens.includes("dairy"))!;
    const g = (await createGroup(host, r.id)) as { id?: string; group_id?: string };
    const id = g.id ?? g.group_id!;
    await expect(addGroupItem(id, { guest_name: "Riya", dish_id: paneer.id, diet: "vegan" })).rejects.toBeInstanceOf(CommerceError);
  });
});
