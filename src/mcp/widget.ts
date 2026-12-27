/**
 * The Twiggy card for MCP Apps hosts (Claude, ChatGPT, VS Code). One sandboxed HTML resource
 * renders whatever result it is handed:
 *   - a cart (view_cart / add_to_cart): the tiffin stack
 *   - a preview (preview_order): items, total, ETA and a "Place order" button the PERSON taps;
 *     above ₹2,000 the button asks twice. The card calls place_order itself, so the order
 *     comes from a human tap in the host's UI, not from the model's next turn.
 *   - an order (place_order / track_order / cancel_order): the local-train tracker, refreshed
 *     by calling track_order every few seconds (the sandbox allows no network of its own).
 * Hosts without MCP Apps simply ignore this and show the text result.
 */
import { APP_BUNDLE } from "./app-bundle.generated";

export const WIDGET_URI = "ui://dabba/order-card.html";

const CSS = `
:root{--paper:#fff7e8;--ink:#16120f;--ink2:#4a3f36;--haldi:#ffc83d;--chilli:#e8412c;--lime:#c6ff3d;--steel:#d9dee3;color-scheme:light}
*{box-sizing:border-box}body{margin:0;font:14px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:transparent}
.card{color:var(--ink);border:2.5px solid var(--ink);border-radius:16px;background:#fff;box-shadow:4px 4px 0 var(--ink);overflow:hidden;margin:4px 8px 10px 4px}
.hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-bottom:2.5px solid var(--ink);font-weight:800}
.hd.lime{background:var(--lime)}.hd.haldi{background:var(--haldi)}.hd.chilli{background:var(--chilli);color:#fff}
.bd{padding:10px 12px}.row{display:flex;justify-content:space-between;gap:8px;padding:2px 0}
.tot{display:flex;justify-content:space-between;align-items:flex-end;border-top:2px dashed #16120f44;margin-top:6px;padding-top:6px}
.big{font-size:22px;font-weight:900;letter-spacing:-.02em}.muted{color:var(--ink2);font-size:12px}
.tier{display:flex;align-items:center;gap:8px;border:2px solid var(--ink);border-top:none;background:linear-gradient(#eef1f4,var(--steel));padding:7px 10px}
.tier:first-child{border-top:2px solid var(--ink);border-radius:12px 12px 0 0}.tier:last-child{border-radius:0 0 12px 12px}
.lid{width:8px;height:22px;border:2px solid var(--ink);border-radius:9px}
.mark{width:13px;height:13px;border:2px solid;border-radius:3px;display:inline-grid;place-items:center}.mark i{width:6px;height:6px;border-radius:50%}
.btn{font:inherit;font-weight:800;color:var(--ink);border:2.5px solid var(--ink);border-radius:999px;padding:8px 14px;background:var(--lime);box-shadow:3px 3px 0 var(--ink);cursor:pointer}
.btn:active{transform:translate(2px,2px);box-shadow:1px 1px 0 var(--ink)}.btn:disabled{opacity:.5;cursor:default}
.btn.ghost{background:#fff}.actions{display:flex;gap:8px;padding:10px 12px;border-top:2.5px solid var(--ink);background:#fdecc8}
.warn{border:2px solid var(--ink);border-radius:10px;background:var(--haldi);padding:4px 8px;font-weight:700;font-size:12px;margin-top:6px}
.code{font:700 11px ui-monospace,monospace;letter-spacing:.12em;background:var(--ink);color:var(--lime);border-radius:6px;padding:2px 6px}
.line{position:relative;display:grid;grid-template-columns:repeat(5,1fr);padding:14px 4px 6px}
.line:before{content:"";position:absolute;left:10%;right:10%;top:22px;height:6px;border:2px solid var(--ink);border-radius:9px;background:var(--steel)}
.st{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:10px;font-weight:800;text-transform:uppercase}
.dot{width:18px;height:18px;border:2.5px solid var(--ink);border-radius:50%;background:#fff;display:grid;place-items:center;font-size:10px}
.dot.on{background:var(--lime)}.err{color:var(--chilli);font-weight:700;padding:6px 12px}
`;

const SCRIPT = `
const { App } = globalThis.__McpApps;
const root = document.getElementById("root");
const app = new App({ name: "dabba-card", version: "1.0.0" }, {});
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
let poll;

function mark(v) {
  const c = v === "veg" ? "#2fbf71" : v === "egg" ? "#ffc83d" : "#e8412c";
  return '<span class="mark" style="border-color:' + c + '"><i style="background:' + c + '"></i></span>';
}

function cart(d) {
  if (!d.items || d.items.length === 0) return '<div class="card"><div class="hd chilli">Your dabba</div><div class="bd muted">Empty for now.</div></div>';
  const lids = ["#e8412c", "#ffc83d", "#c6ff3d", "#8ed1fc"];
  return '<div class="card"><div class="hd chilli"><span>🥡 ' + esc(d.restaurant && d.restaurant.name) + '</span><span>' + inr(d.total) + '</span></div><div class="bd">' +
    d.items.map((it, i) => '<div class="tier"><span class="lid" style="background:' + lids[i % 4] + '"></span>' + mark(it.veg_type) +
      '<span style="flex:1"><b>' + esc(it.name) + '</b><br><span class="muted">' + inr(it.unit_price) + ' × ' + it.quantity + '</span></span><b>' + inr(it.line_total) + '</b></div>').join("") +
    '<div class="tot"><span class="muted">~' + d.eta_minutes + ' min · ' + esc(d.deliver_to) + '</span><span class="big">' + inr(d.total) + '</span></div>' +
    (d.warnings || []).map((w) => '<div class="warn">⚠ ' + esc(w) + '</div>').join("") + '</div></div>';
}

function preview(d) {
  const high = (d.required_acknowledgements || []).includes("HIGH_VALUE");
  const over = (d.required_acknowledgements || []).includes("OVER_BUDGET");
  root.innerHTML = '<div class="card"><div class="hd lime"><span>🧾 Order preview</span><span class="muted">' + esc(d.restaurant.name) + '</span></div><div class="bd">' +
    d.items.map((i) => '<div class="row"><span>' + i.quantity + ' × ' + esc(i.name) + '</span><span>' + inr(i.line_total) + '</span></div>').join("") +
    '<div class="tot"><span class="muted">~' + d.eta_minutes + ' min → ' + esc(d.deliver_to) + '</span><span class="big">' + inr(d.total) + '</span></div>' +
    (high ? '<div class="warn">Above ₹2,000: you will confirm twice.</div>' : '') + (over ? '<div class="warn">Over your ' + inr(d.budget) + ' budget.</div>' : '') +
    '</div><div class="actions"><button class="btn" id="place">Place order · ' + inr(d.total) + '</button><button class="btn ghost" id="no">Not yet</button></div><div class="err" id="err"></div></div>';
  // Above ₹2,000 each tap is a real place_order call: the first one places nothing and returns
  // a one-time step_up_code; only the second tap sends it back. The server enforces the order.
  let stepUp = null;
  const btn = document.getElementById("place");
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = stepUp || !high ? "Placing…" : "Checking…";
    try {
      const acks = (d.required_acknowledgements || []).filter((a) => a !== "HIGH_VALUE");
      const r = await app.callServerTool({ name: "place_order", arguments: Object.assign({ confirmation_id: d.confirmation_id, acknowledgements: acks }, stepUp ? { step_up_code: stepUp } : {}) });
      if (r.isError) {
        let e = {}; try { e = JSON.parse(r.content[0].text); } catch (x) {}
        if (e.error === "SECOND_CONFIRMATION_REQUIRED" && e.step_up_code) { stepUp = e.step_up_code; btn.disabled = false; btn.textContent = "Tap again to confirm " + inr(d.total); return; }
        stepUp = null;
        document.getElementById("err").textContent = e.message || (r.content && r.content[0] && r.content[0].text) || "Could not place the order."; btn.disabled = false; btn.textContent = "Try again"; return;
      }
      order(r.structuredContent);
      try { await app.updateModelContext({ content: [{ type: "text", text: "The person tapped Place order in the Twiggy card. Order " + r.structuredContent.order_id + " is placed (" + inr(d.total) + "). Do not place it again." }] }); } catch (e) {}
    } catch (e) { document.getElementById("err").textContent = String(e && e.message || e); btn.disabled = false; }
  };
  document.getElementById("no").onclick = () => { btn.disabled = true; document.getElementById("err").textContent = "Okay, nothing ordered. Tell the assistant what to change."; };
}

const STATIONS = [["PLACED","Placed"],["ACCEPTED","Accepted"],["PREPARING","Cooking"],["OUT_FOR_DELIVERY","On the way"],["DELIVERED","Delivered"]];
function order(o) {
  const idx = STATIONS.findIndex((s) => s[0] === o.status);
  const code = (String(o.deliver_to || "").split(",").pop().trim().slice(0, 3).toUpperCase() || "TWG") + "·" + o.restaurant.restaurant_id + "·" + String(o.order_id).slice(4, 7).toUpperCase();
  root.innerHTML = '<div class="card"><div class="hd haldi"><span><span class="code">' + esc(code) + '</span> ' + esc(o.restaurant.name) + '</span><span>' +
    (o.status === "CANCELLED" ? "Cancelled" : o.status === "DELIVERED" ? "Delivered 🎉" : (o.minutes_remaining ?? o.eta_minutes) + " min") + '</span></div>' +
    (o.status === "CANCELLED" ? '' : '<div class="line">' + STATIONS.map((s, i) => '<div class="st"><span class="dot ' + (i <= idx ? "on" : "") + '">' + (i === idx && o.status !== "DELIVERED" ? "🛵" : i <= idx ? "✓" : "") + '</span>' + s[1] + '</div>').join("") + '</div>') +
    '<div class="bd muted">' + (o.items || []).map((i) => i.quantity + "× " + esc(i.name)).join(", ") + ' · <b>' + inr(o.total) + '</b> → ' + esc(o.deliver_to) + '</div></div>';
  clearTimeout(poll);
  if (o.status !== "DELIVERED" && o.status !== "CANCELLED") {
    poll = setTimeout(async () => {
      try { const r = await app.callServerTool({ name: "track_order", arguments: { order_id: o.order_id } }); if (!r.isError) order(r.structuredContent); } catch (e) {}
    }, 6000);
  }
}

function render(d) {
  if (!d) return;
  if (d.confirmation_id && d.items) return preview(d);
  if (d.order_id && d.status) return order(d);
  if (Array.isArray(d.items) && "cart_version" in d) { root.innerHTML = cart(d); return; }
}

app.ontoolresult = (p) => { if (!p.isError) render(p.structuredContent); };
app.connect();
`;

export function widgetHtml(): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${CSS}</style></head><body><div id="root"></div><script type="module">${APP_BUNDLE.replace(/<\/script/gi, "<\\/script")}\n${SCRIPT}</script></body></html>`;
}
