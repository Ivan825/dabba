import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const s = JSON.parse(readFileSync("server.json", "utf8"));

describe("server.json for the MCP Registry", () => {
  it("is a remote-only listing within the registry's limits", () => {
    expect(s.$schema).toBe("https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json");
    expect(s.name).toMatch(/^io\.github\.[A-Za-z0-9-]+\/dabba$/);
    expect(s.description.length).toBeLessThanOrEqual(100);
    expect(s.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(s.packages).toBeUndefined();
    expect(s.remotes).toEqual([{ type: "streamable-http", url: "https://dabba-lake.vercel.app/mcp" }]);
    expect(s.repository).toEqual({ url: "https://github.com/Ivan825/dabba", source: "github" });
  });
});
