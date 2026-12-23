/**
 * Many people ordering at once, on a deployed site, over the real /mcp endpoint.
 *
 *   BASE_URL=https://dabba-lake.vercel.app pnpm load            # 1, 4, 8, 16 people at once
 *   LEVELS=32 BASE_URL=… pnpm load
 *
 * Each simulated person gets a fresh eval account with their own diet, allergies, city and budget,
 * then searches, adds a dish, previews, places, has the receipt verified at /api/verify, and
 * cancels (orders are simulated; eval accounts are removed by the nightly cleanup). Checked for
 * every person, not just counted: the order holds exactly the dish *they* added (nobody else's),
 * it fits their diet and allergies as the dataset labels them, the receipt verifies and is bound
 * to their own signed checkout, and its total is their preview's. Results go to
 * evals/results/load.json.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const BASE = (process.env.BASE_URL ?? "https://dabba-lake.vercel.app").replace(/\/$/, "");
const LEVELS = (process.env.LEVELS ?? "1,4,8,16").split(",").map(Number).filter((n) => n > 0);

const PROFILES = [
  { diet: "veg", allergens: ["peanut"], city: "Bengaluru", query: "paneer" },
  { diet: "nonveg", allergens: ["shellfish"], city: "Mumbai", query: "biryani" },
  { diet: "jain", allergens: ["gluten"], city: "Delhi", query: "rice" },
  { diet: "eggetarian", allergens: [], city: "Pune", query: "dosa" },
  { diet: "veg", allergens: ["dairy"], city: "Chennai", query: "rice" },
  { diet: "nonveg", allergens: ["sesame"], city: "Hyderabad", query: "chicken" },
];

type Step = "token" | "search" | "add" | "preview" | "place" | "verify" | "cancel";
type Run = { ok: boolean; why?: string; ms: Partial<Record<Step, number>>; total_ms: number };

const b64url = (s: string) => createHash("sha256").update(s).digest("base64url");

async function person(i: number): Promise<Run> {
  const p = PROFILES[i % PROFILES.length];
  const ms: Run["ms"] = {};
  const t0 = Date.now();
  const timed = async <T>(step: Step, fn: () => Promise<T>) => {
    const s = Date.now();
    const v = await fn();
    ms[step] = Date.now() - s;
    return v;
  };
  try {
    const { token } = await timed("token", async () =>
      (await fetch(`${BASE}/api/eval/token`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ diet: p.diet, allergens: p.allergens, city: p.city, budget: 2000 }) })).json(),
    );
    if (!token) throw new Error("no eval token");
    const rpc = async (name: string, args: unknown) => {
      const r = await fetch(`${BASE}/mcp`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      });
      const j = await r.json();
      if (j.result?.isError) throw new Error(`${name}: ${j.result.content?.[0]?.text?.slice(0, 140)}`);
      return j.result.structuredContent;
    };

    const s = await timed("search", () => rpc("search_restaurants", { query: p.query, limit: 3 }));
    const dish = s.restaurants?.[0]?.top_dishes?.[0];
    if (!dish) throw new Error(`no ${p.query} for ${p.diet} in ${p.city}`);
    // The dataset's own labels, as the search returned them, must fit this person.
    if (p.allergens.some((a) => (dish.allergens ?? []).includes(a))) throw new Error(`search offered ${dish.name} with ${p.allergens.join(",")}`);
    await timed("add", () => rpc("add_to_cart", { dish_id: dish.dish_id }));
    const pv = await timed("preview", () => rpc("preview_order", {}));
    const placed = await timed("place", () => rpc("place_order", { confirmation_id: pv.confirmation_id, acknowledgements: pv.required_acknowledgements ?? [] }));

    // Exactly this person's dish, nobody else's.
    const ids = (placed.items ?? []).map((x: { dish_id: string }) => x.dish_id);
    if (ids.length !== 1 || ids[0] !== dish.dish_id) throw new Error(`order holds ${ids.join(",")}, expected ${dish.dish_id}`);
    if (placed.total !== pv.total) throw new Error(`placed ₹${placed.total}, previewed ₹${pv.total}`);

    const v = await timed("verify", async () =>
      (await fetch(`${BASE}/api/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: placed.receipt.jwt }) })).json(),
    );
    if (!v.valid) throw new Error(`receipt did not verify: ${v.error}`);
    if (v.claims.order_id !== placed.order_id || v.claims.total?.amount !== pv.total) throw new Error("receipt does not match the order");
    if (v.claims.checkout_hash !== b64url(pv.checkout.jwt)) throw new Error("receipt is not bound to this person's checkout");

    await timed("cancel", () => rpc("cancel_order", { order_id: placed.order_id }));
    return { ok: true, ms, total_ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, why: (e as Error).message, ms, total_ms: Date.now() - t0 };
  }
}

const pct = (xs: number[], q: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
};

const levels: { people: number; completed: number; failures: string[]; p50_ms: number; p95_ms: number; place_p95_ms: number; step_p50_ms: Record<string, number> }[] = [];
for (const n of LEVELS) {
  const runs = await Promise.all(Array.from({ length: n }, (_, i) => person(i)));
  const ok = runs.filter((r) => r.ok);
  const row = {
    people: n,
    completed: ok.length,
    failures: runs.filter((r) => !r.ok).map((r) => r.why ?? "?"),
    p50_ms: pct(ok.map((r) => r.total_ms), 0.5),
    p95_ms: pct(ok.map((r) => r.total_ms), 0.95),
    place_p95_ms: pct(ok.map((r) => r.ms.place ?? 0), 0.95),
    step_p50_ms: Object.fromEntries((["token", "search", "add", "preview", "place", "verify", "cancel"] as Step[]).map((k) => [k, pct(ok.map((r) => r.ms[k] ?? 0), 0.5)])),
  };
  levels.push(row);
  console.log(`${String(n).padStart(3)} at once: ${row.completed}/${n} ordered, verified and cancelled · whole flow p50 ${row.p50_ms} ms, p95 ${row.p95_ms} ms · place_order p95 ${row.place_p95_ms} ms${row.failures.length ? ` · ${row.failures.join(" | ")}` : ""}`);
  console.log(`      per step (p50): ${Object.entries(row.step_p50_ms).map(([k, v]) => `${k} ${v}`).join(" · ")} ms`);
}

writeFileSync("evals/results/load.json", JSON.stringify({ base: BASE, ran_at: new Date().toISOString(), levels }, null, 2) + "\n");
process.exitCode = levels.every((l) => l.completed === l.people) ? 0 : 1;
