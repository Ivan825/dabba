import { describe, expect, it } from "vitest";
import { CLIENTS, ONE_CLICK } from "@/lib/connect-clients";

const URL_ = "https://dabba-lake.vercel.app/mcp";
const get = (id: string) => CLIENTS.find((c) => c.id === id)!;

describe("connect instructions for every client", () => {
  it("covers chat apps, coding agents and build-your-own, with no duplicate ids", () => {
    expect(new Set(CLIENTS.map((c) => c.id)).size).toBe(CLIENTS.length);
    expect(CLIENTS.length).toBeGreaterThanOrEqual(25);
    for (const g of ["chat", "code", "build"]) expect(CLIENTS.some((c) => c.group === g)).toBe(true);
    for (const c of CLIENTS) expect(c.link || c.snippets || c.steps, c.id).toBeTruthy();
  });

  it("builds Cursor and LM Studio links with the config base64-encoded, and VS Code's through its web redirect", () => {
    const cursor = new URL(get("cursor").link!(URL_));
    expect(cursor.protocol).toBe("cursor:");
    expect(JSON.parse(atob(cursor.searchParams.get("config")!))).toEqual({ url: URL_ });
    const lm = new URL(get("lmstudio").link!(URL_, "twg_abc"));
    expect(JSON.parse(atob(lm.searchParams.get("config")!))).toEqual({ url: URL_, headers: { Authorization: "Bearer twg_abc" } });
    const vs = new URL(get("vscode").link!(URL_));
    expect(vs.origin).toBe("https://vscode.dev");
    const inner = vs.searchParams.get("url")!;
    expect(inner.startsWith("vscode:mcp/install?")).toBe(true);
    expect(JSON.parse(decodeURIComponent(inner.slice("vscode:mcp/install?".length)))).toEqual({ name: "dabba", type: "http", url: URL_ });
    expect(ONE_CLICK.map((c) => c.id)).toEqual(expect.arrayContaining(["cursor", "vscode", "goose", "lmstudio"]));
  });

  it("puts the token in every snippet when one is chosen, and none when signing in", () => {
    for (const c of CLIENTS.filter((x) => x.token && x.snippets)) {
      expect(c.snippets!(URL_, "twg_secret").map((s) => s.code).join("\n"), c.id).toContain("twg_secret");
    }
    expect(get("claude-code").snippets!(URL_).map((s) => s.code).join("\n")).not.toContain("Bearer");
    expect(get("claude-code").snippets!(URL_)[0].code).toBe(`claude mcp add --transport http dabba ${URL_}`);
    for (const c of CLIENTS.filter((x) => x.snippets)) expect(c.snippets!(URL_).map((s) => s.code).join("\n"), c.id).toContain(URL_);
  });

  it("every JSON config is valid JSON", () => {
    for (const c of CLIENTS.filter((x) => x.snippets)) {
      for (const s of c.snippets!(URL_, "twg_t")) if (s.code.trim().startsWith("{")) expect(() => JSON.parse(s.code), `${c.id}: ${s.title}`).not.toThrow();
    }
  });
});
