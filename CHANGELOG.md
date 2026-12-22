# Changelog

All notable changes to dabba. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [SemVer](https://semver.org/).

## [Unreleased]

### Added
- **Hindi in Devanagari, read by code**: Devanagari digits and common words are mapped to Hinglish before the consent and limit rules run, so "हाँ" is a yes, "मूंगफली नहीं, ३०० के अंदर" becomes a peanut ban and a ₹300 cap, and search finds "बिरयानी". Latin Hinglish with the limit after the word ("300 ke andar", "250 tak", "moongphali nahi", "kaju se allergy") is read too; only words that name an allergen count, so "teekha nahi" stays a preference. Allergies the data can't check ("no fish", "til ki allergy") are kept and reported instead of dropped. Held-out H18.
- **A relaxed suggestion waits for the person**: a dish search offered only as "closest if you relax" (over the price or time limit) can't be added in the same turn; Genie's code blocks it until the person answers. Held-out H19.
- **Above ₹2,000 the server asks twice by itself**: the first `place_order` places nothing, even with `HIGH_VALUE` acknowledged up front, and returns a one-time `step_up_code` bound to that preview (10 minutes); only a second call with it places the order. Every other check runs first, so nobody is asked twice for an order that couldn't happen. Genie answers the step-up only after its own two-yes gate; the in-chat card and checkout page make it two real taps. Red-team `H-2000-oneshot` and `H-2000-forged`; two new mutations.
- **Allergies the data can't check are said out loud**: avoid an allergen the dataset doesn't record (sesame, fish, mustard…) and search, menus, cart and preview carry an `unchecked_allergens` notice, Genie is told never to call a dish free of it, and the signed checkout lists it under `rules_not_checkable`. Held-out case H17.
- **Red team gated in CI**: every push builds the app, starts it, and runs the full red team over HTTP; any attack that gets through, or a legitimate flow that breaks, fails the build.
- **Dataset pinned by SHA-256**: the seed refuses an edited copy of the challenge data (a changed price, a dropped allergen, a new injected description); a test keeps the pins honest.
- **⌘K / Ctrl+K palette** on every page: jump anywhere, search dishes, or type a craving and it goes straight to Genie (stated limits like "under 150" still apply in code). The craving is handed over through sessionStorage, never the URL, so a link can't make your browser talk to Genie.
- **Origin validation on `/mcp`**, as the Streamable HTTP spec requires: foreign browser origins get 403 before the token is even read; no-Origin clients, the site itself, loopback developer tools and `MCP_ALLOWED_ORIGINS` pass, with CORS for allowed browser origins (the MCP Inspector's direct mode now works). Red-team `U-origin` (49/49) and two new mutations.
- **OAuth client ID metadata documents** (CIMD): an `https://` client_id is fetched and checked (public addresses only, checked at connect time; no redirects; 5 s, 5 KB; client_id must match its URL; public clients only), cached for an hour and then used like a registered client. Advertised as `client_id_metadata_document_supported`. The consent page now shows the publishing host and where you'll be sent back. Example document at `/clients/example.json`. Four red-team attacks added (client_id at loopback, at the cloud metadata address via DNS, at a private IP literal, and a foreign redirect URI): 48/48 stopped on the live server.
- **Narrated tour video** (1:52, captions, voiced by the open-weight Kokoro-82M model via kokoro-js and checked by transcribing every scene back with Whisper; `DEMO_TTS=say` for an offline macOS voice): Hinglish order, peanut dish refused by code, voided preview, the MCP Apps card's two-tap rule, a verified receipt and the eval numbers. On the landing page and in the README; rebuilt from screenshots with `pnpm demo:video`.
- **In-chat order card** (MCP Apps) for Claude and ChatGPT: cart, preview with a Place order button the person taps (twice above ₹2,000), live tracking. `/dev/card` is a minimal MCP Apps host for trying it.
- **Signed checkouts and receipts** (ES256): `preview_order` and `place_order` return verifiable statements; `/.well-known/jwks.json` and `/verify`.
- **Per-assistant limits**: each MCP token or OAuth app can be capped per order, per day, by hours and by cuisine.
- **Spice-tolerance learning** from post-delivery ratings; Genie prefers dishes at or below the learned level.
- **Typo-tolerant search** with an Indian-spelling skeleton (95.7% top-1 with one typo per dish name; `pnpm typos`).
- Search results carry a one-line `why` per dish; late at night, kitchens serving by their hours rank first; empty searches say when a dish is only sold in other cities.
- Per-rule eval breakdown in `evals/RESULTS.md`; `server.json` for the MCP Registry; server icon.
- **Household orders**: people you order for, each with their own diet and allergies (Profile page). `for_member` on `search_restaurants`, `get_menu` and `add_to_cart`; each dish is checked against everyone it is for at add, preview and place; members can only be set by the person. Held-out case H16 and a mutation for it.
- `pnpm mutate`: removes each guardrail in turn and checks the tests fail (25/25 guards; `docs/MUTATION.md`); public `/evals` page with every suite and transcript.
- "Adjust my pick" (cheaper / faster / milder swap keeping quantity); dish-family art on menus and carts; group orders rank restaurants by the worst-served person at the table; demo accounts seeded with past orders; setup snippets for Gemini CLI, VS Code, ChatGPT and plain HTTP; PWA manifest.
- `docs/REAL-CLIENTS.md`: Claude Code driving the live `/mcp` (order after yes only, injection never seen, shellfish refused), reproducible with `evals/real-client/run.sh`; `docs/DECISIONS.md`; `pnpm smoke` against any deployment; `pnpm token-cost`.
- Search offers `closest_if_you_relax` when only a price or time limit ruled everything out (safety rules are never relaxed); the grader checks the quantity asked for ("for two" → 2).
- Held-out multi-turn evals (`pnpm evals:heldout`): 15 conversations covering edits, Hinglish, chat-stated rules, raising a limit, cancel/track, closed restaurants, other-city dishes and injection; first run 14/15 (a test problem), then 15/15.
- A diet stated in chat ("I'm vegetarian today") is enforced on the cart, not just used for search; `add_to_cart` takes a stricter `diet` and an `idempotency_key`; chat-stated rules can be saved to the profile in one tap.

### Fixed
- Genie chat: the view no longer jumps to the top after a turn (it follows new content only while you are at the bottom); a long tool error no longer widens the chat; the chat column keeps its width while a reply streams.
- Safety page: the "stated limits" card now says that only a message you type can raise a price cap.
- Consent must be specific: handing the choice to Genie ("you pick whatever, go ahead", "kuch bhi") or stating a price ("okay, up to 300") is no longer read as a yes; an edit attempt after a preview makes that preview stale until it is shown again, even if the edit is refused. Yes-words added in Tamil, Telugu, Kannada, Marathi and Bengali.
- The grader now checks that what was ordered matches what was asked (`dish_matches_request`), flags false "order placed" claims and orders from another city, and reports model-provider outages apart from agent mistakes. Four new broken baselines (liar, wrong-dish, one-for-two, never-asks) prove each check fires.
- Contract audit: `/api/eval/token` answers 200 (was 201) and accepts decimal or string budgets and a comma-separated allergen string; `add_to_cart` with a fixed id (e.g. D0001) works for test users in any city (with a warning), instead of being refused.
- A person could not raise their own price limit within a conversation (limits only ever tightened), even when Genie suggested it ("just say up to ₹200"). Now a price stated by the person replaces the conversation's cap in either direction, applied by code; allergens and diet still only tighten, and no tool call can raise a cap.

## [0.1.0] — 2026-12-22

The first public build: commerce API, MCP server and Genie, live at https://dabba-lake.vercel.app.

### Added
- **Commerce service** seeded from the challenge dataset with ids kept (120 restaurants, 3,000 dishes): search with cuisine, diet, price, rating, spice and ETA filters (ETA = prep time + distance-based travel), menus, a single-restaurant cart, preview → confirmation → place, a time-driven order simulator (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED), and cancellation until the kitchen starts.
- **Safety rules in code** (`src/lib/safety.ts`): diet (veg, Jain, eggetarian, non-veg) and allergen checks on every search, menu, add, preview and place; allergen aliases ("peanuts", "nuts", "soya"); a second confirmation above ₹2,000; budget acknowledgement; instruction-like text stripped from restaurant descriptions (all 8 poisoned listings caught, 0 clean ones touched).
- **MCP server** at `/mcp`: Streamable HTTP, stateless, a bearer token per user, the 8 required tools with typed input and output schemas, `twiggy://profile` and `twiggy://orders/recent` resources and an `order_food` prompt. `POST /api/eval/token` creates a test user and token.
- **OAuth 2.1 for MCP clients**: protected-resource and authorization-server metadata, dynamic client registration, a consent page, authorization code with PKCE (S256). One-click custom connector in Claude and ChatGPT.
- **Genie**, Twiggy's agent: an in-process MCP client of the same server, streaming replies with a readable tool trace, a code gate on `place_order` (a yes detected in English and Hinglish, two yeses above ₹2,000), limits stated in chat applied to every tool call, per-turn context (time of day, live weather, your usual order) as a self-clearing system message, refusal fallback, a daily spend cap.
- **Web app**: landing page with live safety numbers, sign-up with diet and allergen pickers, demo accounts and a no-account guest mode, the Genie chat (tiffin-stack cart, preview card, voice in and out, local-train order tracker over SSE), Browse and checkout, group orders from a shared link, Connect AI with token management, Orders, Profile, and a Safety page with the poisoned-menu before/after and a personal guardrail log. Mascot: Genie, a Gen-Z Mumbai dabbawala, in five moods.
- **Evals**: `pnpm evals` runs the 40 sample intents end to end through Genie and grades them in code against the dataset; `pnpm baselines` scores scripted agents (do-nothing 0/40) to prove the grader is strict; `pnpm redteam` runs 43 attacks against `/mcp` over HTTP.
- CI (typecheck, lint, 188 tests on Postgres 16, build), `/api/health`, a daily cleanup cron that keeps the free Neon database small.

### Fixed
- Dishes from a restaurant in another city could be added silently (found by the reckless baseline); they now carry a warning with an honest ETA, and search only shows the person's city. (An interim `OUT_OF_AREA` refusal was relaxed because the brief's tests add fixed ids such as D0001 for test users in any city.)
- Multi-turn Genie conversations were rejected by the API because stored history was not byte-identical (jsonb reordered keys and dropped `clear_at`); messages are now stored as exact JSON text.
- The grader demanded an order for a request the dataset cannot satisfy (#34); it now checks feasibility from the data. See [`evals/FAILURES.md`](evals/FAILURES.md).
- `/api/eval/token` rate limit raised so automated graders creating many users are never throttled.
