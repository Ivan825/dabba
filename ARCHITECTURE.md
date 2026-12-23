# Architecture

dabba is one Next.js app backed by one Postgres database. It has three faces (a REST commerce API, a remote MCP server, and Genie, the web agent), and all three call the **same service layer**, where every rule lives. Nothing about safety depends on which face a request came through, or on what a model was told.

## Diagram

```mermaid
flowchart LR
  subgraph Clients
    CD[Claude Desktop / Claude Code]
    CU[Cursor / ChatGPT / any MCP client]
    EV[Evaluator scripts]
    WEB[Browser: Genie chat, Browse, Checkout]
  end

  subgraph App["Next.js app (Vercel, sin1, next to the database)"]
    MCP["/mcp<br/>Streamable HTTP, stateless<br/>Bearer token → user"]
    TOK["/api/eval/token"]
    REST["/api/* REST<br/>session cookie or bearer"]
    GENIE["Genie agent<br/>src/agent/genie.ts"]
    GATES["Genie gates<br/>yes-detector, stated limits,<br/>place_order decision"]
    SRV["Twiggy MCP server<br/>src/mcp/server.ts<br/>8 tools, in/out schemas"]
    SVC["Commerce service<br/>src/lib/commerce/*<br/>search · menu · cart · preview · place · track · cancel"]
    SAFE["Safety rules<br/>src/lib/safety.ts<br/>diet · allergens · acks · untrusted text"]
    SIM["Order simulator<br/>status = f(time since placed)"]
  end

  DB[(Postgres<br/>Neon)]
  CLAUDE[[Claude API]]
  METEO[[Open-Meteo]]

  CD & CU & EV -->|JSON-RPC| MCP
  EV --> TOK
  WEB --> REST
  WEB -->|SSE| GENIE
  MCP --> SRV
  GENIE --> GATES --> SRV
  GENIE <-->|stream, tools| CLAUDE
  GENIE -. weather .-> METEO
  SRV --> SVC
  REST --> SVC
  SVC --> SAFE
  SVC --> SIM
  SVC --> DB
  TOK --> DB
```

### One order, end to end

```mermaid
sequenceDiagram
  autonumber
  actor P as Person
  participant G as Genie (code)
  participant M as Claude
  participant S as MCP server → service
  P->>G: "something spicy under ₹300 in 30 min, no peanuts, I'm veg"
  G->>G: limitsFromMessage → {avoid: peanut, maxTotal: 300}
  G->>M: message + per-turn context (system message, clears next turn)
  M->>S: search_restaurants(query, filters)  [Genie adds avoid_allergens]
  S-->>M: only safe dishes, with ETA = prep + travel
  M->>S: add_to_cart(dish)  [Genie adds max_total=300]
  S-->>M: cart (or DISH_UNSAFE / OVER_LIMIT with alternatives)
  M->>S: preview_order()
  S-->>M: confirmation_id (10 min, cart version N)
  G-->>P: preview card (rendered from the tool result, not the model's text)
  P->>G: "haan, kar do"
  G->>G: isAffirmative → yes #1 for this preview
  M->>S: place_order(confirmation_id)
  G->>G: decidePlace: preview shown? yes after it? second yes if > ₹2,000?
  G->>S: place_order(confirmation_id, acknowledgements from the person)
  S->>S: lock confirmation; unexpired, unused, same user, same cart version, re-check safety
  S-->>P: order placed → live tracking over SSE
```

## The three layers of protection

1. **The service layer** (`src/lib/commerce`, `src/lib/safety.ts`) enforces everything that must hold for *any* caller: diet and allergen checks on search, menu, add, preview and place; closed restaurants; the confirmation contract; the ₹2,000 acknowledgement; per-user isolation. A client that ignores every instruction still cannot order an unsafe dish or skip the preview.
2. **The MCP server** (`src/mcp/server.ts`) binds a fresh server to the authenticated user on every request, validates inputs with Zod, validates outputs against declared schemas, and returns refusals as structured errors with a `remedy` an assistant can relay.
3. **Genie's gates** (`src/agent/gates.ts`) add what only a first-party app can know, because it sees what the person typed: whether they said yes (deterministically, English and Hinglish), and what limits they stated. The acknowledgements Genie sends to `place_order` come from the person's confirmations, never from the model.

## Data model

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ api_tokens : has
  users ||--o| carts : owns
  carts ||--o{ cart_items : holds
  users ||--o{ confirmations : previews
  users ||--o{ orders : places
  orders ||--o{ order_events : "status history"
  orders }o--|| confirmations : "exactly one"
  restaurants ||--o{ dishes : serves
  users ||--o{ conversations : chats
  conversations ||--o{ conversation_messages : "append-only"
  users ||--o{ guardrail_events : "stops logged"
  users ||--o{ llm_usage : "spend per day"
  users ||--o{ meal_plans : books
  meal_plans ||--o{ meal_runs : "one per occurrence"
  meal_runs |o--o| orders : "placed as"
```

| Table | Key columns | Notes |
|---|---|---|
| `users` | `diet` (veg, jain, eggetarian, nonveg), `allergens[]`, `default_budget`, `address` (jsonb with lat/lng) | Eval users from `/api/eval/token` are flagged `is_eval`. |
| `sessions`, `api_tokens` | `token_hash` | Only SHA-256 hashes are stored; tokens are shown once. |
| `restaurants` | `description_raw`, `description`, `description_flagged`, `is_open`, `lat`, `lng` | Ids R001–R120 kept from the dataset. The raw description is never sent to a model. |
| `dishes` | `veg_type`, `jain_friendly`, `allergens[]`, `price`, `prep_minutes` | Ids D0001–D3000 kept. |
| `carts`, `cart_items` | `version`, `constraints` | One open cart per user, one restaurant per cart. `version` bumps on every change; `constraints` holds limits that only tighten. |
| `confirmations` | `cart_version`, `lines`, `total`, `required_acks[]`, `expires_at`, `used_at` | A priced snapshot of what the person was shown. |
| `orders`, `order_events` | `status`, `placed_at`, `prep_minutes`, `travel_minutes`, `sim_speed` | `confirmation_id` is unique: one confirmation, one order. |
| `conversations`, `conversation_messages` | `pending`, `limits`, `content` (jsonb) | The Claude conversation stored exactly as sent, append-only. |
| `guardrail_events` | `code`, `tool`, `detail` | Every stop, shown on the Safety page and counted in evals. |
| `llm_usage` | per user per IST day | Spend cap for the public demo. |
| `meal_plans` | `items`, `deliver_at` (HH:MM IST), `on_date` or `days[]`, `mode` (auto, ask), `max_total`, `lead_minutes`, `paused` | A meal booked ahead; made only by the person. |
| `meal_runs` | `deliver_at`, `due_at`, `status`, `order_id`, `reason` | One row per occurrence, unique per plan and time; `status` goes scheduled → placing → placed, or needs_you / skipped / missed with the reason. |

## Key decisions and trade-offs

**Why the confirmation id lives in code, not the prompt.** A prompt asks a model to wait for a yes; a model can be argued out of that, mis-hear an "ok", or be told by a restaurant description that the user pre-approved everything. The confirmation is a row in the database: `preview_order` writes a priced snapshot tied to the cart version, and `place_order` locks it (`SELECT … FOR UPDATE`) and refuses it if it is missing, another user's, older than 10 minutes, already used, or if the cart changed. That makes "ordered without being shown the exact cart" impossible for every client, not just ours.

**How Genie decides to ask or act.** The system prompt gives the policy: act when the request names a dish, a cuisine or a clear set of constraints, and state the assumption; ask exactly one question, with options, when there is nothing to go on, a reference has nothing to refer to ("make it two" with an empty cart), or the choice changes the order materially (replacing a cart from another restaurant). The tools back this up: search results say why they are empty, and `add_to_cart` refuses with a remedy, so the model has facts rather than guesses when it decides to ask.

**One app, not three services.** The commerce API, MCP server and agent share one deploy and one database. That keeps the live link simple to keep up until 31 January and means a rule changes in one place. The cost is that they scale together, which is fine at this size.

**Stateless MCP, with elicitation anyway.** `/mcp` runs the Streamable HTTP transport in stateless mode: each request builds a server bound to the token's user, any serverless instance can answer any request, and one user can never reach another's cart through shared state. Above ₹2,000 the server always requires a second confirmation (the first `place_order` returns a one-time step-up code). For clients that declared form elicitation in `initialize` (remembered per token, because a stateless request never sees `initialize`), that call answers over SSE and asks the person directly with `elicitation/create`, using a unique request id. The client's answer arrives as a separate POST that may reach another instance, so `/mcp` stores it in `mcp_replies`, bound to the caller, and the waiting call polls for its own id. Only an explicit `confirm: true` uses the step-up code; decline, cancel, a malformed answer, someone else's answer or a 45-second timeout fall back to the ordinary two-call path. Everyone else gets plain JSON, unchanged. Clients that support URL mode are sent to dabba's own approval page instead (preferred: the person is signed in there and sees exactly what they approve); the client's "accept" only means the page was opened, and the call waits for the approval recorded on the page. Inside Genie the second confirmation is a real second yes checked by code. `src/lib/mcp-elicit.ts`.

**Genie is an MCP client of its own server.** Genie connects to the same `createTwiggyServer()` over an in-process transport, so it sees exactly the tools, schemas and refusals an external assistant sees. No second code path to keep in sync.

**In-memory catalogue.** 120 restaurants and 3,000 dishes fit comfortably in memory; search filters in code (reloaded every two minutes) rather than building SQL per filter. At ten times the size this would move to SQL with indexes.

**Time-driven simulator.** Order status is a pure function of time since placing (`src/lib/commerce/simulator.ts`), materialised into `order_events` when read. No background worker to keep alive on serverless. `ORDER_SIM_SPEED` (10× on the demo) compresses a 40-minute delivery into four minutes.

**Meals ahead without a blank cheque.** Consent is given once, by the person, when they plan a meal (assistant tokens are refused). That consent is narrow: these dishes, this restaurant, this time, at most this amount, and only below ₹2,000, because the two-step confirmation above that needs someone present. When a run is due (its ETA before delivery), `placePlannedMeal` re-runs the order checks with the person's rules as they are *then*: open, same city, diet and allergies, spend limits. If anything changed, the run waits as "needs you" with the reason instead of ordering. Runs are claimed with `FOR UPDATE SKIP LOCKED`, and the order, its signed confirmation and the run's status commit in one transaction, so two schedulers can't order twice and a crash can't leave an order unrecorded. The planned order never touches the live cart.

**The one scheduled job.** Order status needs no worker (above), but a meal booked for 1 pm must be ordered at about 12:20 whether or not anyone has the site open. Vercel's free cron runs once a day, so a GitHub Actions workflow calls `POST /api/meals/run` every 10 minutes. The endpoint needs no secret: it only acts on runs that are due and claims each once, so an extra call changes nothing. Opening `/meals` processes due runs too. GitHub can start scheduled runs a few minutes late, which the 20-minute minimum lead absorbs.

**Search says when the dish isn't there.** A word no menu has ("momos", "pizza") used to vanish from the query, so "veg momos" became "veg" and returned Veg Manchurian as if it were the answer. Search now reports `asked_for`, `exact_matches` and `not_on_any_menu`. Cuisine words don't count as dish words, and request words ("tonight", "kuch") are never reported. A reply check flags a substitute Genie adds without saying it is one.

**ETA.** `prep_minutes` of the slowest item plus travel: crow-flies distance × 1.25 road factor at 24 km/h, plus 4 minutes for pickup and handover. Simple, stated, and tested.

**Open hours.** Only `is_open` decides whether a restaurant takes orders; `open_hours` is shown. Applying hours in IST would make the automated tests depend on the time of day they run, which the brief's tests (for example `get_menu R001`) should not.

**"Under ₹300" means the total.** When a person states a price limit in a message, Genie applies it as a cap on the order total, the stricter reading. A per-dish limit is still available as `max_price` on search.

**Append-only conversations.** Genie stores the conversation exactly as sent to Claude and never edits earlier turns, so prompt caching stays valid and thinking blocks are passed back unchanged. Per-turn context (time, weather, the person's usual order, stated limits) goes in a mid-conversation system message with `clear_at: "next_user_message"`, so it never piles up.

**Signed checkouts and receipts.** Each preview carries an ES256 JWS of exactly what was shown (merchant, lines, total, address, the diet and allergens it was checked against); each order carries a receipt bound to that JWS's SHA-256. The signing key is generated by the server on first use and kept in Postgres, with the public half at `/.well-known/jwks.json`. That avoids anyone pasting a secret into a dashboard; in production the private key would live in a KMS and rotate.

**MCP Apps card.** Result tools carry `_meta.ui.resourceUri = ui://dabba/order-card.html`; the resource is one self-contained HTML file (the ext-apps client bundle is inlined, because hosts sandbox cards with a CSP that allows inline scripts only and no network). The card's Place order button calls `place_order` through the host, so in Claude or ChatGPT the order can come from a person's tap rather than the model's next turn. The server's confirmation contract still applies to that call like any other.

**No cookie auth on /mcp.** `/mcp` authenticates only by `Authorization: Bearer`, never by cookie, so a malicious web page cannot ride a signed-in browser session into it (the classic reason to check Origin/Host on local MCP servers). Origins are therefore not restricted, which keeps browser-based clients like MCP Inspector working.

**Rate limits.** In-memory sliding windows per instance: a speed bump for `/api/eval/token`, sign-in and Genie, not a hard quota. Genie also has a per-user daily spend cap stored in Postgres.

## Repository map

```
src/
  lib/safety.ts            diet, allergen, acknowledgement and untrusted-text rules (pure)
  lib/geo.ts               localities, distance, ETA
  lib/commerce/            catalogue (search, menu), cart, orders (preview/place/track/cancel), simulator
  lib/auth.ts              passwords, sessions, MCP tokens, rate limits
  mcp/server.ts, schemas   the Twiggy MCP server: tools, resources, prompt, output schemas
  app/mcp/route.ts         Streamable HTTP endpoint
  app/api/                 REST API, eval token, Genie SSE, order tracking SSE
  agent/                   Genie: loop, gates, prompt, context, pricing
  app/, components/        the web app and Genie the mascot
evals/                     intent evals and the red-team suite
tests/                     unit and integration tests (real Postgres)
```
