import { describe, expect, it } from "vitest";
import { dictionaryFor, isRtl, LANGS, translate, type Key } from "@/lib/i18n/dictionary";

const FULL = ["hi", "bn", "te", "mr", "ta", "ur", "gu", "kn", "ml", "or", "pa", "as"] as const;

describe("the website in the languages of India", () => {
  it("offers English and the 22 scheduled languages, each named in its own script", () => {
    expect(LANGS).toHaveLength(23);
    expect(new Set(LANGS.map((l) => l.code)).size).toBe(23);
    for (const l of LANGS.filter((x) => x.code !== "en")) expect(/[A-Za-z]/.test(l.name)).toBe(false);
  });

  it("the twelve most spoken languages have every string; none is left in English", () => {
    const en = dictionaryFor("en");
    for (const code of FULL) {
      const d = dictionaryFor(code);
      for (const k of Object.keys(en) as Key[]) {
        expect(d[k], `${code}.${k}`).toBeTruthy();
        // Short UI words may borrow English ("AI", "₹"), but a sentence must not be the English one.
        if (en[k].length > 12) expect(d[k], `${code}.${k}`).not.toBe(en[k]);
      }
    }
  });

  it("keeps the {name} slot and fills it; other languages fall back to English", () => {
    for (const code of FULL) expect(translate(code, "greet", { name: "Asha" })).toContain("Asha");
    expect(translate("brx", "intro")).toBe(translate("en", "intro"));
    expect(translate("ne", "greet", { name: "Asha" })).toContain("Asha");
  });

  it("lays out Urdu, Kashmiri and Sindhi right to left, and nothing else", () => {
    expect(LANGS.filter((l) => isRtl(l.code)).map((l) => l.code).sort()).toEqual(["ks", "sd", "ur"]);
  });
});
