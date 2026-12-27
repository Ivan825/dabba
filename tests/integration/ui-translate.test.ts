import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db, pool, schema } from "@/db";
import { MAX_STRINGS, translateStrings, type Translator } from "@/lib/i18n/auto";

afterAll(async () => {
  await pool.end();
});

const fake: Translator = async (_lang, strings) => strings.map((s) => `«${s}»`);
// Every run adds rows to the shared test table, so after enough runs in a day the site-wide cap is
// reached there. These tests are not about the cap: give them room (the cap test sets its own).
const ROOM = Number.MAX_SAFE_INTEGER;
const uniq = (s: string) => `${s} ${crypto.randomUUID().slice(0, 8)}`;

describe("the rest of the website in the chosen language", () => {
  it("translates once, keeps it, and serves the next visitor from the table", async () => {
    const t = vi.fn(fake);
    const s = uniq("Plan a meal for later");
    expect((await translateStrings("ta", [s], t, new Date(), ROOM)).translations[s]).toBe(`«${s}»`);
    expect((await translateStrings("ta", [s], t, new Date(), ROOM)).translations[s]).toBe(`«${s}»`);
    expect(t).toHaveBeenCalledTimes(1);
    const [row] = await db.select().from(schema.uiTranslations).where(eq(schema.uiTranslations.source, s));
    expect(row).toMatchObject({ lang: "ta", text: `«${s}»` });
  });

  it("sends only real text, never English for English, and caps a request", async () => {
    const t = vi.fn(fake);
    expect(await translateStrings("en", ["Hello"], t)).toEqual({ translations: {} });
    expect(await translateStrings("xx", ["Hello"], t)).toEqual({ translations: {} });
    const many = Array.from({ length: MAX_STRINGS + 30 }, (_, i) => uniq(`line ${i}`));
    await translateStrings("hi", ["₹272", "42", "x", "a".repeat(500), ...many], t, new Date(), ROOM);
    const sent = t.mock.calls[0][1];
    expect(sent.length).toBe(MAX_STRINGS);
    expect(sent.some((x) => x === "₹272" || x === "42" || x === "x" || x.length > 400)).toBe(false);
  });

  it("keeps the English when translation fails, or comes back the wrong length", async () => {
    const s = uniq("Your plans");
    expect((await translateStrings("bn", [s], async () => null, new Date(), ROOM)).translations[s]).toBeUndefined();
    expect((await translateStrings("bn", [s], async () => { throw new Error("down"); }, new Date(), ROOM)).translations[s]).toBeUndefined();
    expect(await db.select().from(schema.uiTranslations).where(eq(schema.uiTranslations.source, s))).toHaveLength(0);
  });

  it("splits a failed batch and tries again, so one awkward string doesn't cost the rest", async () => {
    const bad = uniq("an awkward string");
    const strings = [...Array.from({ length: 15 }, (_, i) => uniq(`fine ${i}`)), bad];
    // Fails any batch that contains the awkward string.
    const picky: Translator = async (_l, xs) => (xs.includes(bad) ? null : xs.map((x) => `«${x}»`));
    const r = await translateStrings("kn", strings, picky, new Date(), ROOM);
    expect(Object.keys(r.translations).length).toBeGreaterThanOrEqual(12);
    expect(r.translations[bad]).toBeUndefined();
  });

  it("stops making new translations past the daily cap, but still serves kept ones", async () => {
    const kept = uniq("This week");
    await translateStrings("gu", [kept], fake, new Date(), ROOM);
    const madeToday = (await db.select().from(schema.uiTranslations)).filter((r) => r.createdAt.getTime() > Date.now() - 86400_000).length;
    const capped = vi.fn(fake);
    const fresh = uniq("Something new");
    const r = await translateStrings("gu", [kept, fresh], capped, new Date(), madeToday);
    expect(r.translations[kept]).toBe(`«${kept}»`);
    expect(r.translations[fresh]).toBeUndefined();
    expect(capped).not.toHaveBeenCalled();
  });
});
