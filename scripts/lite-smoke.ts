/**
 * Smoke test for `pnpm dev:lite` (PGlite, one connection). Run after migrate + seed with
 * DATABASE_URL=pglite:<dir>. The guardrail paths write logs and tokens through `db` inside a transaction,
 * which once deadlocked PGlite and froze the whole server; each step must finish in seconds.
 */
import { db, schema } from "@/db";
import { addToCart, viewCart } from "@/lib/commerce/cart";
import { audit, verifyAudit } from "@/lib/audit";
import { loadCatalogue } from "@/lib/commerce/catalogue";
import { eq } from "drizzle-orm";
import { loadActor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { exchangeCode, issueCode, registerClient, s256 } from "@/lib/oauth";

const within = <T>(label: string, p: Promise<T>, ms = 10_000) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`${label}: no answer in ${ms} ms (deadlock?)`)), ms))]);

const [u] = await db.insert(schema.users).values({ email: `lite-${Date.now()}@test.local`, name: "Lite", diet: "veg", allergens: ["peanut"], address: defaultAddress("Bengaluru"), isEval: true }).returning();
const actor = (await loadActor(u.id))!;
const cat = await loadCatalogue();
const peanutDish = [...cat.dishes.values()].find((d) => d.allergens.includes("peanut") && d.vegType === "veg" && cat.restaurants.get(d.restaurantId)?.city === "Bengaluru");
if (!peanutDish) throw new Error("no peanut dish in Bengaluru to test with");

const refused = await within("peanut dish for a peanut allergy", addToCart(actor, { dish_id: peanutDish.id }).then(() => "added", (e: { code?: string }) => e.code ?? String(e)));
if (refused !== "DISH_UNSAFE") throw new Error(`expected DISH_UNSAFE, got ${refused}`);
// The refusal rolled its transaction back, but the log of the refusal must stay.
const logged = await within("read the refusal log", db.select().from(schema.guardrailEvents).where(eq(schema.guardrailEvents.userId, u.id)));
if (!logged.length) throw new Error("the refusal was not logged (rolled back with the transaction)");

// A catalogue reload started by another request while a transaction is open must not deadlock it.
(globalThis as { catalogue?: { loadedAt: number } }).catalogue!.loadedAt = 0;
await within(
  "catalogue reload during a transaction",
  Promise.all([
    db.transaction(async (tx) => {
      await tx.select().from(schema.users).limit(1);
      await new Promise((r) => setTimeout(r, 30));
      return loadCatalogue();
    }),
    new Promise((r) => setTimeout(r, 5)).then(() => loadCatalogue()),
  ]),
);

const cid = await registerClient("Lite smoke", ["https://client.example/cb"]);
const verifier = "l".repeat(50);
const code = await issueCode(cid, u.id, "https://client.example/cb", s256(verifier));
const tok = await within("OAuth code exchange", exchangeCode({ code, client_id: cid, redirect_uri: "https://client.example/cb", code_verifier: verifier }));
if (!("access_token" in tok)) throw new Error(`token exchange failed: ${JSON.stringify(tok)}`);

// A refused add must leave nothing behind (the write rolls back with the transaction).
const pricey = [...cat.dishes.values()].find((d) => !d.allergens.includes("peanut") && d.vegType === "veg" && d.price > 150 && cat.restaurants.get(d.restaurantId)?.city === "Bengaluru");
if (!pricey) throw new Error("no dish over ₹150 to test with");
const over = await within("an add over the stated limit", addToCart(actor, { dish_id: pricey.id, max_total: 100 }).then(() => "added", (e: { code?: string }) => e.code ?? String(e)));
if (over === "added") throw new Error("an add over the limit was accepted");
const cartAfter = await within("view cart", viewCart(actor));
if ((cartAfter as { items?: unknown[] }).items?.length) throw new Error(`a refused add left ${JSON.stringify((cartAfter as { items?: unknown[] }).items)} in the cart`);

// The same code exchanged twice at once yields one token.
const code2 = await issueCode(cid, u.id, "https://client.example/cb", s256(verifier));
const both = await within("concurrent code exchange", Promise.all([1, 2].map(() => exchangeCode({ code: code2, client_id: cid, redirect_uri: "https://client.example/cb", code_verifier: verifier }))));
if (both.filter((r) => "access_token" in r).length !== 1) throw new Error(`concurrent exchange gave ${JSON.stringify(both)}`);

// Concurrent audit rows keep the hash chain whole.
await within("concurrent audit", Promise.all(Array.from({ length: 12 }, (_, i) => audit({ actorRole: "system", action: `lite-smoke-${i}` }))));
const chain = await within("verify audit chain", verifyAudit());
if (!(chain as { ok?: boolean }).ok) throw new Error(`audit chain broken: ${JSON.stringify(chain)}`);

const after = await within("a plain query afterwards", db.select().from(schema.users).limit(1));
console.log(`dev:lite smoke OK: peanut dish refused and logged, catalogue reload mid-transaction, over-limit add left nothing (${over}), one token for a code used twice, audit chain whole, ${after.length} row read`);
process.exit(0);
