import { describe, expect, it } from "vitest";
import { plainSchema, toChat } from "@/agent/openai-compat";

describe("Genie's history in the OpenAI-compatible shape", () => {
  it("turns tool calls and results into assistant tool_calls and tool messages, keeping only the latest context message", () => {
    const chat = toChat("SYSTEM", [
      { role: "user", content: [{ type: "text", text: "paneer under 300" }] },
      { role: "system", content: "old context" },
      { role: "assistant", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "Looking." }, { type: "tool_use", id: "t1", name: "search_restaurants", input: { query: "paneer" } }] },
      { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: '{"count":3}' }] },
      { role: "system", content: "new context" },
    ]);
    expect(chat).toEqual([
      { role: "system", content: "SYSTEM\n\n## This turn\nnew context" },
      { role: "user", content: "paneer under 300" },
      { role: "assistant", content: "Looking.", tool_calls: [{ id: "t1", type: "function", function: { name: "search_restaurants", arguments: '{"query":"paneer"}' } }] },
      { role: "tool", tool_call_id: "t1", content: '{"count":3}' },
    ]);
  });

  it("turns exclusive bounds into inclusive ones", () => {
    expect(plainSchema({ type: "integer", exclusiveMinimum: 0 })).toEqual({ type: "integer", minimum: 1 });
    expect(plainSchema({ type: "number", exclusiveMinimum: 0, exclusiveMaximum: 5 })).toEqual({ type: "number", minimum: 0, maximum: 5 });
  });

  it("removes schema keywords some APIs reject, keeps the rest", () => {
    expect(plainSchema({ $schema: "x", type: "object", additionalProperties: false, properties: { mode: { const: "set" }, q: { type: "string", examples: ["a"] } }, required: ["q"] })).toEqual({
      type: "object",
      properties: { mode: { enum: ["set"] }, q: { type: "string" } },
      required: ["q"],
    });
  });
});
