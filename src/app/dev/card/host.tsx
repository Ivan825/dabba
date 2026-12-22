"use client";
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { useRef, useState } from "react";

const URI = "ui://dabba/order-card.html";

export function CardHost() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [log, setLog] = useState<string[]>([]);
  const say = (s: string) => setLog((l) => [...l, s]);

  async function run(quantity: number) {
    setLog([]);
    const tok = await (await fetch("/api/eval/token", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 5000 }) })).json();
    const client = new Client({ name: "dabba-dev-host", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL("/mcp", window.location.origin), { requestInit: { headers: { authorization: `Bearer ${tok.token}` } } }));
    say("connected to /mcp as a fresh veg, no-peanut user");
    const s = await client.callTool({ name: "search_restaurants", arguments: { query: "paneer", limit: 1 } });
    const dish = (s.structuredContent as { restaurants: { top_dishes: { dish_id: string; name: string }[] }[] }).restaurants[0].top_dishes[0];
    await client.callTool({ name: "add_to_cart", arguments: { dish_id: dish.dish_id, quantity } });
    const preview = await client.callTool({ name: "preview_order", arguments: {} });
    say(`added ${quantity} × ${dish.name}; preview issued`);

    const res = await client.readResource({ uri: URI });
    const html = (res.contents[0] as { text: string }).text;
    const iframe = frame.current!;
    iframe.srcdoc = html;
    await new Promise((r) => (iframe.onload = r));
    const bridge = new AppBridge(client, { name: "dabba-dev-host", version: "1.0.0" }, { serverTools: {}, openLinks: {}, logging: {} });
    bridge.oninitialized = () => {
      say("card initialised; sending the preview result");
      void bridge.sendToolResult(preview as Parameters<typeof bridge.sendToolResult>[0]);
    };
    await bridge.connect(new PostMessageTransport(iframe.contentWindow!, iframe.contentWindow!));
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="flex gap-2">
        <button className="btn btn-primary" onClick={() => run(1)}>Preview a normal order</button>
        <button className="btn btn-haldi" onClick={() => run(9)}>Preview a ₹2,000+ order</button>
      </div>
      <iframe ref={frame} title="Twiggy card" sandbox="allow-scripts" className="h-[420px] w-full rounded-2xl border-[2.5px] border-dashed border-ink/40 bg-paper" />
      <pre className="code-block">{log.join("\n") || "Press a button."}</pre>
    </div>
  );
}
