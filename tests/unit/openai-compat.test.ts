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

import { forAnthropic } from "@/agent/openai-compat";

describe("Gemini thought signatures", () => {
  const hist = [
    { role: "user" as const, content: "paneer" },
    { role: "assistant" as const, content: [{ type: "tool_use", id: "c1", name: "search_restaurants", input: {}, compat_extra: { google: { thought_signature: "SIG" } } }] },
    { role: "user" as const, content: [{ type: "tool_result", tool_use_id: "c1", content: "{}" }] },
    { role: "assistant" as const, content: [{ type: "tool_use", id: "c2", name: "view_cart", input: {} }] },
  ];
  it("sends each call's signature back, and Google's placeholder for a call without one", () => {
    const calls = toChat("S", hist, { gemini: true }).flatMap((m) => ("tool_calls" in m && m.tool_calls) || []);
    expect(calls.map((c) => c.extra_content)).toEqual([{ google: { thought_signature: "SIG" } }, { google: { thought_signature: "skip_thought_signature_validator" } }]);
  });
  it("sends no signatures to other providers (they may refuse the field), and Claude never sees it", () => {
    const calls = toChat("S", hist).flatMap((m) => ("tool_calls" in m && m.tool_calls) || []);
    expect(calls.map((c) => c.extra_content)).toEqual([undefined, undefined]);
    expect(JSON.stringify(forAnthropic(hist))).not.toContain("compat_extra");
  });
});
