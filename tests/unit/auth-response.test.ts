import { describe, expect, it } from "vitest";
import { authResponse } from "@/components/auth-forms";

const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

describe("sign-in errors say which side failed", () => {
  it("passes a good answer through", async () => {
    await expect(authResponse(reply(200, { ok: true }))).resolves.toEqual({ ok: true });
  });
  it("a wrong password shows the server's own words", async () => {
    await expect(authResponse(reply(401, { message: "Wrong email or password." }))).rejects.toThrow("Wrong email or password.");
  });
  it("a server error never reads like a wrong password", async () => {
    await expect(authResponse(reply(500, { message: "Wrong email or password." }))).rejects.toThrow(/having trouble right now \(error 500\).*weren't the problem/);
    await expect(authResponse(async () => new Response("<html>bad gateway</html>", { status: 502 }))).rejects.toThrow(/error 502/);
  });
  it("no connection says so", async () => {
    await expect(
      authResponse(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).rejects.toThrow(/Couldn't reach dabba/);
  });
});
