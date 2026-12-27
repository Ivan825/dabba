import { describe, expect, it } from "vitest";
import { widgetHtml } from "@/mcp/widget";

/** In ChatGPT's dark theme the card's buttons inherited white text ("Not yet" was white on white). */
describe("the order card stays readable in a dark host", () => {
  const html = widgetHtml();
  it("declares a light colour scheme", () => expect(html).toMatch(/color-scheme:light/));
  it("gives the card and its buttons explicit ink text", () => {
    expect(html).toMatch(/\.card\{color:var\(--ink\)/);
    expect(html).toMatch(/\.btn\{[^}]*color:var\(--ink\)/);
  });
});
