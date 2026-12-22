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
check("eval token → /mcp tools/list → search → preview", async () => {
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
  return `8 tools; previewed ${dish.name} ₹${p.total}`;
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
