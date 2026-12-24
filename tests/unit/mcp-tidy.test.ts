import { describe, expect, it } from "vitest";
import { tidyToolCalls } from "@/mcp/tidy";

const call = (name: string, args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });

describe("tool arguments from clients that fill every field", () => {
  it("drops nulls, keeps real values, never invents one", () => {
    const out = tidyToolCalls(call("search_restaurants", { query: "dosa", cuisine: null, max_price: null, city: undefined, veg_only: false }));
    expect(out.params.arguments).toEqual({ query: "dosa", veg_only: false });
  });
  it("a missing required field stays missing (so it's still refused)", () => {
    expect(tidyToolCalls(call("place_order", { confirmation_id: null, acknowledgements: null })).params.arguments).toEqual({});
  });
  it("reads a text limit as a number and caps it at 20", () => {
    expect(tidyToolCalls(call("search_restaurants", { limit: "50" })).params.arguments).toEqual({ limit: 20 });
    expect(tidyToolCalls(call("search_restaurants", { limit: "5" })).params.arguments).toEqual({ limit: 5 });
    expect(tidyToolCalls(call("search_restaurants", { limit: 999 })).params.arguments).toEqual({ limit: 20 });
  });
  it("leaves other messages and batches alone except their tool calls", () => {
    const init = { jsonrpc: "2.0", id: 0, method: "initialize", params: { x: null } };
    expect(tidyToolCalls(init)).toEqual(init);
    const batch = tidyToolCalls([init, call("get_menu", { restaurant_id: "R001", show_unsafe: null })]);
    expect((batch[1] as ReturnType<typeof call>).params.arguments).toEqual({ restaurant_id: "R001" });
  });
});
