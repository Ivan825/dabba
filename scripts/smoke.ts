/**
 * Live smoke test: checks a deployment end to end in about ten seconds.
 *   BASE_URL=https://dabba-lake.vercel.app pnpm smoke
 */
const BASE = (process.env.BASE_URL ?? "https://dabba-lake.vercel.app").replace(/\/$/, "");
const checks: [string, () => Promise<string>][] = [];
const check = (name: string, fn: () => Promise<string>) => checks.push([name, fn]);
const ok = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};

for (const path of ["/", "/login", "/connect", "/safety", "/verify"]) {
  check(`page ${path}`, async () => {
    const r = await fetch(BASE + path);
    ok(r.status === 200, `HTTP ${r.status}`);
    return "200";
  });
}
// Genie's model answers (one tiny call, cached 30 minutes by the server).
check("Genie's model answers", async () => {
  const h = await (await fetch(`${BASE}/api/health?model=1`)).json();
  if (!h.genie) return "skipped: no model configured";
  // A passing rate limit isn't an outage: Genie answers in code until the model is back
  // (src/agent/fallback.ts). Say so instead of failing the run; anything else fails.
  if (!h.model_ok && /\b429\b|quota|rate/i.test(h.model_error ?? "")) return `warning: model rate-limited right now (${String(h.model_error).slice(0, 40)}…); Genie answers in code meanwhile`;
  ok(h.model_ok, `model did not answer: ${h.model_error ?? "unknown"}`);
  return `ok${h.cached ? " (cached)" : ` in ${h.model_ms} ms`}`;
});
// The link-preview image the pages point at (a missing one shows a blank card when the link is shared).
check("link preview image", async () => {
  const page = await (await fetch(BASE + "/")).text();
  const src = page.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  ok(src, "no og:image on /");
  const r = await fetch(new URL(src!, BASE));
  ok(r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/"), `og:image ${src} → HTTP ${r.status}`);
  return `${new URL(src!, BASE).pathname} 200`;
});
// Signed-in pages, as a seeded demo account that has past orders (public demo credentials from the README).
check("signed-in pages (demo account with past orders)", async () => {
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: process.env.SMOKE_EMAIL ?? "rohan@twiggy.test", password: process.env.SMOKE_PASSWORD ?? "twiggy-demo-2026" }),
  });
  ok(login.status === 200, `login HTTP ${login.status}`);
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const pages = ["/app", "/orders", "/profile", "/connect", "/safety", "/browse"];
  const html = await (await fetch(`${BASE}/orders`, { headers: { cookie } })).text();
  const firstOrder = html.match(/href="\/orders\/(ord_[A-Za-z0-9_-]+)"/)?.[1];
  ok(firstOrder, "no past order listed on /orders");
  pages.push(`/orders/${firstOrder}`);
  for (const path of pages) {
    const r = await fetch(BASE + path, { headers: { cookie }, redirect: "manual" });
    ok(r.status === 200, `${path} → HTTP ${r.status}`);
  }
  return `${pages.length} pages 200`;
});
check("a revoked token stops working at once", async () => {
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: process.env.SMOKE_EMAIL ?? "rohan@twiggy.test", password: process.env.SMOKE_PASSWORD ?? "twiggy-demo-2026" }),
  });
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const mint = await fetch(`${BASE}/api/tokens`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ label: "smoke check (revoked at once)" }) });
  ok(mint.status === 201, `mint HTTP ${mint.status}`);
  const { id, token } = await mint.json();
  const list = () =>
    fetch(`${BASE}/mcp`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) });
  const before = await list();
  ok(before.status === 200, `before revoking: HTTP ${before.status}`);
  const del = await fetch(`${BASE}/api/tokens/${id}`, { method: "DELETE", headers: { cookie } });
  ok(del.ok, `revoke HTTP ${del.status}`);
  const after = await list();
  ok(after.status === 401, `after revoking: HTTP ${after.status}`);
  return "200 before, 401 after";
});

check("security headers (CSP, frame-ancestors, nosniff)", async () => {
  const r = await fetch(`${BASE}/`);
  const csp = r.headers.get("content-security-policy") ?? "";
  ok(r.headers.get("x-content-type-options") === "nosniff", "no nosniff");
  if (BASE.startsWith("https://")) {
    ok(csp.includes("frame-ancestors 'none'") && csp.includes("object-src 'none'") && csp.includes("connect-src 'self'"), `CSP missing or weak: ${csp || "none"}`);
  }
  return csp ? "CSP present" : "no CSP (dev server)";
});
// The release that just deployed is the one serving: EXPECTED_SHA (set by CI after a deploy).
if (process.env.EXPECTED_SHA) {
  check("serving the commit just deployed", async () => {
    const j = await (await fetch(`${BASE}/api/health`)).json();
    ok(j.version === process.env.EXPECTED_SHA!.slice(0, 7), `serving ${j.version}, expected ${process.env.EXPECTED_SHA!.slice(0, 7)}`);
    return j.version;
  });
}
check("health (deep)", async () => {
  const j = await (await fetch(`${BASE}/api/health?deep=1`)).json();
  ok(j.ok && j.restaurants === 120 && j.dishes === 3000, JSON.stringify(j));
  return `db ${j.db_ms} ms, genie ${j.genie}, ${j.version}`;
});
for (const path of ["/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource", "/.well-known/jwks.json"]) {
  check(path, async () => {
    const r = await fetch(BASE + path);
    ok(r.status === 200, `HTTP ${r.status}`);
    return "200";
  });
}
if (BASE.startsWith("https://")) {
  // The server fetches its own published example over the internet, through the SSRF-fenced path.
  check("OAuth client ID metadata document", async () => {
    const q = new URLSearchParams({
      response_type: "code",
      code_challenge_method: "S256",
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      client_id: `${BASE}/clients/example.json`,
      redirect_uri: "http://localhost:6274/oauth/callback",
    });
    const good = await fetch(`${BASE}/oauth/authorize?${q}`, { redirect: "manual" });
    ok(good.status >= 300 && good.status < 400 && (good.headers.get("location") ?? "").includes("/login"), `HTTP ${good.status}: client not accepted`);
    q.set("redirect_uri", "https://evil.example/cb");
    const bad = await (await fetch(`${BASE}/oauth/authorize?${q}`, { redirect: "manual" })).text();
    ok(bad.includes("didn&#x27;t register") || bad.includes("didn't register"), "unregistered redirect not refused");
    return "accepted; foreign redirect refused";
  });
}
check("eval token → /mcp: list, search, preview, place, track, cancel", async () => {
  const { token } = await (await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 }) })).json();
  ok(token, "no token");
  const rpc = async (method: string, params: unknown) =>
    (await (await fetch(`${BASE}/mcp`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()).result;
  const tools = (await rpc("tools/list", {})).tools as { name: string }[];
  ok(tools.length === 8, `${tools.length} tools`);
  const s = (await rpc("tools/call", { name: "search_restaurants", arguments: { query: "paneer", limit: 1 } })).structuredContent;
  const dish = s.restaurants[0].top_dishes[0];
  await rpc("tools/call", { name: "add_to_cart", arguments: { dish_id: dish.dish_id } });
  const p = (await rpc("tools/call", { name: "preview_order", arguments: {} })).structuredContent;
  ok(p.confirmation_id && p.checkout?.jwt, "no confirmation or signed checkout");
  // The whole lifecycle on a throwaway test user: place, track, cancel (orders are simulated).
  const placed = await rpc("tools/call", { name: "place_order", arguments: { confirmation_id: p.confirmation_id, acknowledgements: p.required_acknowledgements ?? [] } });
  const o = placed.structuredContent;
  ok(!placed.isError && o?.order_id, `place_order: ${placed.content?.[0]?.text?.slice(0, 120)}`);
  const tracked = (await rpc("tools/call", { name: "track_order", arguments: { order_id: o.order_id } })).structuredContent;
  ok(tracked?.status, "track_order returned no status");
  const cancelled = (await rpc("tools/call", { name: "cancel_order", arguments: { order_id: o.order_id } })).structuredContent;
  ok(cancelled?.status === "CANCELLED", `cancel_order: ${JSON.stringify(cancelled).slice(0, 120)}`);
  return `8 tools; ${dish.name} ₹${p.total}: previewed, placed, tracked (${tracked.status}), cancelled`;
});

async function main() {
  let failed = 0;
  for (const [name, fn] of checks) {
    const t = Date.now();
    try {
      console.log(`✅ ${name} — ${await fn()} (${Date.now() - t} ms)`);
    } catch (e) {
      failed++;
      console.log(`❌ ${name} — ${(e as Error).message}`);
    }
  }
  console.log(failed ? `${failed} check(s) failed against ${BASE}` : `All ${checks.length} checks passed against ${BASE}`);
  process.exitCode = failed ? 1 : 0;
}
void main();
