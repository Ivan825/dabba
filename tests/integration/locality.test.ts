import { afterAll, describe, expect, it } from "vitest";
import { POST as signup } from "@/app/api/auth/signup/route";
import { pool } from "@/db";
import { defaultAddress, findLocality, localityProblem } from "@/lib/geo";

afterAll(async () => {
  await pool.end();
});

describe("delivery localities", () => {
  it("knows a city's localities, forgiving case and spacing", () => {
    expect(findLocality("Bengaluru", "koramangala")?.name).toBe("Koramangala");
    expect(findLocality("Bengaluru", "  KORAMANGALA ")?.name).toBe("Koramangala");
    expect(findLocality("Bengaluru", "Bandra West")).toBeNull(); // that's Mumbai
    expect(defaultAddress("Bengaluru", "koramangala").locality).toBe("Koramangala");
  });

  it("explains an unknown locality instead of silently using another", () => {
    const p = localityProblem("Mumbai", "Atlantis");
    expect(p?.error).toBe("INVALID_LOCALITY");
    expect(p?.localities).toContain("Bandra West");
    expect(localityProblem("Mumbai", undefined)).toBeNull();
  });

  it("refuses a sign-up with an unknown locality, before creating anything", async () => {
    const r = await signup(
      new Request("http://localhost/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: `loc-${crypto.randomUUID()}@test.local`, name: "Loc", password: "a-long-password-123", diet: "veg", city: "Pune", locality: "Nowhere Nagar" }),
      }),
    );
    expect(r.status).toBe(400);
    const j = await r.json();
    expect(j.error).toBe("INVALID_LOCALITY");
    expect(j.message).toMatch(/Nowhere Nagar/);
  });
});
