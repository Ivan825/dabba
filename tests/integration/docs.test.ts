import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_DOCS, listPublicTools } from "@/lib/docs";
import { CONSOLE_TOOLS } from "@/lib/tool-console";

describe("the developer docs can't drift from the code", () => {
  it("every error code the server can return is explained, and nothing else", () => {
    const src = readFileSync("src/lib/commerce/errors.ts", "utf8");
    const union = src.slice(src.indexOf("export type ErrorCode"), src.indexOf(";", src.indexOf("export type ErrorCode")));
    const codes = [...union.matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]).sort();
    expect(Object.keys(ERROR_DOCS).sort()).toEqual(codes);
    for (const d of Object.values(ERROR_DOCS)) expect(d.meaning.length * d.next.length).toBeGreaterThan(0);
  });
  it("the tool reference is the server's own list, every argument described", async () => {
    const tools = await listPublicTools();
    expect(tools.map((t) => t.name)).toEqual([...CONSOLE_TOOLS]);
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(20);
      for (const p of t.params) expect(p.description, `${t.name}.${p.name}`).not.toBe("");
    }
  });
});
