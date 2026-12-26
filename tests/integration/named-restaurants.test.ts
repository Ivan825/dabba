import { afterAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { loadCatalogue, namedRestaurants } from "@/lib/commerce/catalogue";

afterAll(async () => {
  await pool.end();
});

describe("every restaurant a message names", () => {
  it("finds two or three, in order, and none when none is named", async () => {
    const cat = await loadCatalogue();
    const [a, b, c] = [...cat.restaurants.values()].slice(0, 3).map((r) => r.name);
    expect(namedRestaurants(`biryani from ${a} and dosa from ${b}`, cat)).toEqual([a, b]);
    expect(namedRestaurants(`from ${a}, ${b} and ${c}`, cat)).toEqual([a, b, c]);
    expect(namedRestaurants(`paneer from ${c}`, cat)).toEqual([c]);
    expect(namedRestaurants("biryani please", cat)).toEqual([]);
  });
});
