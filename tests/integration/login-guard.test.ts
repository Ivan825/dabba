import { afterAll, describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/auth/login/route";
import { pool } from "@/db";
import { clearFailures, lockedFor, MAX_FAILURES, recordFailure, WINDOW_MS } from "@/lib/login-guard";

afterAll(async () => {
  await pool.end();
});

const attempt = (email: string, password = "wrong-password") =>
  login(new Request("http://x/api/auth/login", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.1` }, body: JSON.stringify({ email, password }) }));

describe("wrong passwords, counted per email in the database", () => {
  it("five wrong passwords lock the email; an unknown email gets exactly the same answers", async () => {
    for (const email of [`real-or-not-${crypto.randomUUID()}@example.com`, `nobody-${crypto.randomUUID()}@example.com`]) {
      for (let i = 0; i < MAX_FAILURES; i++) expect((await attempt(email)).status).toBe(401);
      const r = await attempt(email);
      expect(r.status).toBe(429);
      expect((await r.json()).message).toMatch(/Too many wrong passwords for this email\. Try again in 15 minutes\./);
    }
  });

  it("the window resets after 15 minutes, and a success clears the count", async () => {
    const email = `w-${crypto.randomUUID()}@example.com`;
    const t0 = new Date();
    for (let i = 0; i < MAX_FAILURES - 1; i++) await recordFailure(email, t0);
    await recordFailure(email, new Date(t0.getTime() + WINDOW_MS + 1000)); // a new window: count 1, not 5
    expect(await lockedFor(email, new Date(t0.getTime() + WINDOW_MS + 2000))).toBe(0);
    for (let i = 0; i < MAX_FAILURES; i++) await recordFailure(email);
    expect(await lockedFor(email)).toBeGreaterThan(0);
    await clearFailures(email);
    expect(await lockedFor(email)).toBe(0);
  });

  it("never locks the public demo accounts, whose password is published", async () => {
    for (let i = 0; i < MAX_FAILURES + 2; i++) await recordFailure("asha@twiggy.test");
    expect(await lockedFor("asha@twiggy.test")).toBe(0);
  });
});
