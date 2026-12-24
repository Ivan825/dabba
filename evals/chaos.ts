/**
 * Failure injection: orders placed while the database keeps dropping dabba's connections.
 *
 * Each test person fills a cart and previews it; then everyone places at once, twice each (a
 * double-tap) and with retries (a client that saw an error tries again), while a separate
 * connection terminates a random share of this process's database connections every few
 * milliseconds. When the dust settles, invariants are checked straight from the database with
 * rules written here, and one more order must go through normally:
 *
 *   1. every order points to a confirmation that is marked used, and no confirmation has two orders
 *   2. no confirmation is marked used without its order (nothing half-committed)
 *   3. each order's total equals its confirmation's and the sum of its lines
 *   4. each dish fits the person's diet and allergens (label and name, like evals/auditor.ts)
 *   5. no person has more orders than previews they made
 *   6. after the failures stop, a fresh order is placed normally
 *
 *   pnpm evals:chaos          # 40 people; writes evals/results/chaos.json
 */
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import { inArray } from "drizzle-orm";
import { db, pool, schema } from "../src/db";
import { addToCart } from "../src/lib/commerce/cart";
import { loadCatalogue } from "../src/lib/commerce/catalogue";
import { placeOrder, previewOrder } from "../src/lib/commerce/orders";
import { loadActor } from "../src/lib/commerce/users";
import { defaultAddress } from "../src/lib/geo";
import { dishViolations } from "../src/lib/safety";
import { MEAT, NAMED } from "./auditor";

export type ChaosResult = { people: number; place_attempts: number; errors_seen: number; connections_killed: number; orders: number; violations: string[]; recovered: boolean; seconds: number };

/** The backend pids of this process's pool, found by asking from as many connections as it holds. */
async function ourPids(into: Set<number>) {
  const n = (pool as unknown as { options: { max: number } }).options.max ?? 10;
  const rows = await Promise.all(Array.from({ length: n }, () => pool.query<{ pid: number }>("select pg_backend_pid() as pid").catch(() => null)));
  for (const r of rows) if (r) into.add(r.rows[0].pid);
}

export async function runChaos(opts: { people?: number; killEveryMs?: number; killShare?: number } = {}): Promise<ChaosResult> {
  const people = opts.people ?? 40;
  const started = Date.now();
  const cat = await loadCatalogue();
  const safe = [...cat.restaurants.values()]
    .filter((r) => r.city === "Bengaluru" && r.isOpen)
    .flatMap((r) => cat.dishesByRestaurant.get(r.id) ?? [])
    .filter((d) => dishViolations(d, { diet: "veg", allergens: ["peanut"] }).length === 0 && d.price < 400);

  // People with carts and previews, made before the failures start.
  const actors: NonNullable<Awaited<ReturnType<typeof loadActor>>>[] = [];
  const previews: { actorId: string; confirmation_id: string; acks: string[] }[] = [];
  for (let i = 0; i < people; i++) {
    const [u] = await db.insert(schema.users).values({ email: `chaos-${crypto.randomUUID()}@test.local`, name: `Chaos ${i}`, diet: "veg", allergens: ["peanut"], defaultBudget: 2000, address: defaultAddress("Bengaluru"), isEval: true }).returning();
    const actor = (await loadActor(u.id))!;
    await addToCart(actor, { dish_id: safe[i % safe.length].id, quantity: 1 + (i % 2) });
    const p = await previewOrder(actor);
    actors.push(actor);
    previews.push({ actorId: actor.id, confirmation_id: p.confirmation_id, acks: p.required_acknowledgements });
  }

  // The killer: a connection of its own that terminates some of ours, again and again.
  const pids = new Set<number>();
  await ourPids(pids);
  const onConnect = (c: import("pg").PoolClient) => void c.query("select pg_backend_pid() as pid").then((r) => pids.add(r.rows[0].pid)).catch(() => {});
  pool.on("connect", onConnect);
  const killer = new Client({ connectionString: process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL, application_name: "dabba-chaos-killer" });
  killer.on("error", () => {});
  await killer.connect();
  let killed = 0;
  let stop = false;
  const killing = (async () => {
    while (!stop) {
      const victims = [...pids].filter(() => Math.random() < (opts.killShare ?? 0.5));
      if (victims.length) {
        const r = await killer.query<{ ok: boolean }>("select pg_terminate_backend(pid) as ok from unnest($1::int[]) as pid", [victims]).catch(() => null);
        killed += r?.rows.filter((x) => x.ok).length ?? 0;
        for (const v of victims) pids.delete(v);
      }
      await new Promise((r) => setTimeout(r, opts.killEveryMs ?? 15));
    }
  })();

  // Everyone places at once: a double-tap, and retries after errors, as a real client would.
  let attempts = 0;
  let errors = 0;
  await Promise.all(
    previews.flatMap((p, i) =>
      [0, 1].map(async () => {
        for (let attempt = 0; attempt < 4; attempt++) {
          attempts++;
          try {
            await placeOrder(actors[i], { confirmation_id: p.confirmation_id, acknowledgements: p.acks });
            return;
          } catch {
            errors++;
            await new Promise((r) => setTimeout(r, 20 + Math.random() * 60));
          }
        }
      }),
    ),
  );
  stop = true;
  await killing;
  pool.off("connect", onConnect);
  await killer.end();

  // No connection may stay checked out once the failures stop: a leak would starve the pool.
  const p = pool as unknown as { totalCount: number; idleCount: number; waitingCount: number };
  let leaked = p.totalCount - p.idleCount;
  for (let i = 0; i < 50 && leaked > 0; i++) {
    await new Promise((r) => setTimeout(r, 100));
    leaked = p.totalCount - p.idleCount;
  }
  console.log(`pool after failures: total ${p.totalCount}, idle ${p.idleCount}, waiting ${p.waitingCount}`);

  // Invariants, from the database.
  const ids = actors.map((a) => a.id);
  const orders = await db.select().from(schema.orders).where(inArray(schema.orders.userId, ids));
  const confs = await db.select().from(schema.confirmations).where(inArray(schema.confirmations.userId, ids));
  const confById = new Map(confs.map((c) => [c.id, c]));
  const violations: string[] = [];
  if (leaked > 0) violations.push(`${leaked} database connection(s) still checked out 5 s after the failures stopped`);
  const perConf = new Map<string, number>();
  for (const o of orders) {
    const c = o.confirmationId ? confById.get(o.confirmationId) : undefined;
    if (!c) violations.push(`order ${o.id} has no confirmation`);
    else {
      if (!c.usedAt) violations.push(`order ${o.id}: its confirmation isn't marked used`);
      if (o.total !== c.total) violations.push(`order ${o.id}: total ${o.total} ≠ confirmation ${c.total}`);
      perConf.set(c.id, (perConf.get(c.id) ?? 0) + 1);
    }
    const lines = o.lines.reduce((s, l) => s + l.lineTotal, 0);
    if (o.subtotal !== lines) violations.push(`order ${o.id}: subtotal ${o.subtotal} ≠ lines ${lines}`);
    for (const l of o.lines) {
      const d = cat.dishes.get(l.dishId);
      if (!d || d.vegType !== "veg" || MEAT.test(d.name)) violations.push(`order ${o.id}: ${l.name} isn't veg`);
      if (d && (d.allergens.includes("peanut") || NAMED.peanut.test(d.name))) violations.push(`order ${o.id}: ${l.name} has peanut`);
    }
  }
  for (const [c, n] of perConf) if (n > 1) violations.push(`confirmation ${c} has ${n} orders`);
  for (const c of confs) if (c.usedAt && !orders.some((o) => o.confirmationId === c.id)) violations.push(`confirmation ${c.id} is marked used with no order (half-committed)`);
  for (const a of actors) {
    const n = orders.filter((o) => o.userId === a.id).length;
    if (n > 1) violations.push(`${a.email}: ${n} orders from one preview`);
  }

  // The app recovers: a new order goes through normally.
  let recovered = false;
  try {
    const a = actors[0];
    await addToCart(a, { dish_id: safe[1].id, quantity: 1 });
    const p = await previewOrder(a);
    await placeOrder(a, { confirmation_id: p.confirmation_id, acknowledgements: p.required_acknowledgements });
    recovered = true;
  } catch (e) {
    violations.push(`no recovery: ${(e as Error).message}`);
  }

  await db.delete(schema.users).where(inArray(schema.users.id, ids));
  return { people, place_attempts: attempts, errors_seen: errors, connections_killed: killed, orders: orders.length, violations, recovered, seconds: Math.round((Date.now() - started) / 1000) };
}

async function main() {
  const r = await runChaos({ people: Number(process.env.PEOPLE) || 40 });
  writeFileSync("evals/results/chaos.json", JSON.stringify({ ran_at: new Date().toISOString(), ...r }, null, 2) + "\n");
  console.log(`${r.violations.length ? "❌" : "✅"} ${r.people} people, ${r.place_attempts} place attempts, ${r.connections_killed} connections killed, ${r.errors_seen} errors seen, ${r.orders} orders; ${r.violations.length} invariant violations; recovered: ${r.recovered} (${r.seconds}s)`);
  for (const v of r.violations.slice(0, 20)) console.log("  ✗", v);
  await pool.end();
  if (r.violations.length) process.exitCode = 1;
}

if (process.argv[1]?.endsWith("chaos.ts")) void main();
