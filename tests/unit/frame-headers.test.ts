import { describe, expect, it } from "vitest";
import config from "../../next.config";

describe("framing rules", () => {
  it("deny framing everywhere except the public embed menu", async () => {
    const rules = await config.headers!();
    const deny = rules.find((r) => r.headers.some((h) => h.key === "X-Frame-Options" && h.value === "DENY"))!;
    const re = new RegExp(`^${deny.source.replace("/((?!embed/).*)", "/((?!embed/).*)")}$`);
    for (const p of ["/", "/checkout", "/approve/cnf_1", "/oauth/authorize", "/embedx", "/api/embed/x"]) expect(re.test(p)).toBe(true);
    expect(re.test("/embed/R001")).toBe(false);
    const embed = rules.find((r) => r.source === "/embed/:path*")!;
    expect(embed.headers.some((h) => h.key === "X-Frame-Options")).toBe(false);
  });
});
