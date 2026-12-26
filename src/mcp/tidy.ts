/**
 * Clients differ in how they fill tool arguments. Some send every optional field as null
 * ({"cuisine": null, "max_price": null}); some send numbers as text ("limit": "50"). Before the
 * strict argument check, null values are dropped (an optional field is then simply absent; a
 * required one is still missing and still refused) and a text limit becomes a number, capped at 20.
 * Nothing is invented: no field gains a value it didn't have.
 *
 * Control characters (a NUL byte in an order id, say) are removed from text arguments: Postgres
 * refuses NUL in text, which would surface as an internal error instead of "no such order".
 */
type Msg = { method?: unknown; params?: { name?: unknown; arguments?: unknown } };

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const clean = (v: unknown): unknown => (typeof v === "string" ? v.replace(CONTROL, "") : Array.isArray(v) ? v.map(clean) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v);

function tidyArgs(args: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === null || v === undefined) continue;
    if (k === "limit") {
      const n = typeof v === "string" && /^\s*\d{1,4}\s*$/.test(v) ? Number(v) : v;
      out[k] = typeof n === "number" && Number.isFinite(n) ? Math.min(20, Math.max(1, Math.round(n))) : n;
      continue;
    }
    out[k] = clean(v);
  }
  return out;
}

export function tidyToolCalls<T>(body: T): T {
  const one = (m: unknown) => {
    const msg = m as Msg;
    if (msg && msg.method === "tools/call" && msg.params && msg.params.arguments && typeof msg.params.arguments === "object" && !Array.isArray(msg.params.arguments)) {
      return { ...msg, params: { ...msg.params, arguments: tidyArgs(msg.params.arguments as Record<string, unknown>) } };
    }
    return m;
  };
  return (Array.isArray(body) ? body.map(one) : one(body)) as T;
}
