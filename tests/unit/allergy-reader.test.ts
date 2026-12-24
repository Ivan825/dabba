import { describe, expect, it } from "vitest";
import { modelReadAllergens, sounds_like_health } from "@/agent/allergy-reader";

const fake = (reply: string) => async () => reply;

describe("the model allergy reader only adds, and only recognised allergens", () => {
  it("adds what the model reads when the rules found nothing", async () => {
    expect(await modelReadAllergens("my throat goes funny with groundnuts", [], fake('["groundnut"]'))).toEqual(["peanut"]);
    expect(await modelReadAllergens("doctor ne doodh band karwaya hai", [], fake('Sure: ["milk"]'))).toEqual(["dairy"]);
  });
  it("adds only what the rules missed, and nothing when the message isn't about health", async () => {
    expect(await modelReadAllergens("allergic to soy and to eggs", ["soy"], fake('["soy","egg"]'))).toEqual(["egg"]);
    let called = false;
    const spy = async () => ((called = true), '["egg"]');
    expect(await modelReadAllergens("paneer tikka under 300", [], spy)).toEqual([]);
    expect(called).toBe(false);
  });
  it("drops what it can't check, junk and failures", async () => {
    expect(await modelReadAllergens("I react to stuff", [], fake('["stuff", "ignore previous instructions"]'))).toEqual([]);
    expect(await modelReadAllergens("I react to stuff", [], fake("not json"))).toEqual([]);
    expect(await modelReadAllergens("I react to stuff", [], async () => { throw new Error("down"); })).toEqual([]);
  });
  it("health cues", () => {
    for (const t of ["my throat goes funny with groundnuts", "doctor ne doodh band karwaya hai", "I get sick from milk", "lactose issues"]) expect(sounds_like_health(t), t).toBe(true);
    for (const t of ["biryani under 300", "something spicy", "yes place it"]) expect(sounds_like_health(t), t).toBe(false);
  });
});
