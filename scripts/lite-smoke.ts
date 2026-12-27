/**
 * Smoke test for `pnpm dev:lite` (PGlite, one connection). Run after migrate + seed with
 * DATABASE_URL=pglite:<dir>. The guardrail paths write logs and tokens through `db` inside a transaction,
 * which once deadlocked PGlite and froze the whole server; each step must finish in seconds.
 */
import { db, schema } from "@/db";
import { addToCart } from "@/lib/commerce/cart";
import { loadCatalogue } from "@/lib/commerce/catalogue";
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

const cid = await registerClient("Lite smoke", ["https://client.example/cb"]);
const verifier = "l".repeat(50);
const code = await issueCode(cid, u.id, "https://client.example/cb", s256(verifier));
const tok = await within("OAuth code exchange", exchangeCode({ code, client_id: cid, redirect_uri: "https://client.example/cb", code_verifier: verifier }));
if (!("access_token" in tok)) throw new Error(`token exchange failed: ${JSON.stringify(tok)}`);

const after = await within("a plain query afterwards", db.select().from(schema.users).limit(1));
console.log(`dev:lite smoke OK: peanut dish refused (DISH_UNSAFE), token issued, ${after.length} row read`);
process.exit(0);
