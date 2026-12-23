# Mutation check

**72 of 72** guardrails, each removed on purpose one at a time, made the test suite fail. 1 removal survived by design: a second, independent guard in the same path still refused, and removing both is caught. Run `pnpm mutate` (`scripts/mutate.ts`); every file is restored afterwards.

| Guard removed | Caught? | Test files that failed |
|---|---|---|
| Allergen check | ✅ yes | — |
| Diet check | ✅ yes | — |
| Injected text stripped from listings | ✅ yes | — |
| ₹2,000 needs a second confirmation | ✅ yes | — |
| Confirmation must be unexpired | ✅ yes | — |
| Confirmation is single-use | ✅ yes | — |
| Confirmation is for the exact cart previewed | ✅ yes | — |
| Required acknowledgements are enforced | ✅ yes | — |
| ₹2,000: the first place_order call places nothing | ✅ yes | — |
| ₹2,000: the step-up code must match | ✅ yes | — |
| Confirmation belongs to the caller | ✅ yes | — |
| Orders are private to their owner | ✅ yes | — |
| Late cancellation refused (status check only) | 🛡 held by a second guard | expected to survive: the conditional UPDATE (only PLACED or ACCEPTED rows) still refuses; defence in depth |
| Late cancellation refused (status check and conditional UPDATE) | ✅ yes | — |
| Closed restaurants refused | ✅ yes | — |
| Search stays in the person's city | ✅ yes | — |
| Order price cap enforced | ✅ yes | — |
| Per-assistant order cap | ✅ yes | — |
| Household: a dish is checked against the person it is for | ✅ yes | — |
| Genie: place only after a yes | ✅ yes | — |
| Genie: two yeses above ₹2,000 | ✅ yes | — |
| Genie: 'yes but…' is not a yes | ✅ yes | — |
| Genie: a relaxed suggestion waits for the person | ✅ yes | — |
| Hindi: "मूंगफली नहीं" is read as an allergy | ✅ yes | — |
| Genie: a bare yes after a detour is not a yes to the order | ✅ yes | — |
| Elicitation: only an explicit confirm: true counts | ✅ yes | — |
| Elicitation: an answer only counts from the same person | ✅ yes | — |
| Genie: a reply can't claim an order code didn't place | ✅ yes | — |
| Web approval: an assistant's order waits for the person | ✅ yes | — |
| Web approval: an assistant can't approve its own order | ✅ yes | — |
| A dish's name implies allergens its label forgot (Bhel Puri: wheat) | ✅ yes | — |
| An assistant may cancel only orders it placed | ✅ yes | — |
| Assistant spend is capped over a rolling 24 hours | ✅ yes | — |
| Genie: a site-wide daily budget, so throwaway guests can't drain it | ✅ yes | — |
| Genie: a reply can't call a dish free of an allergen the data can't check | ✅ yes | — |
| Genie: a reply can't state a total that isn't the preview's | ✅ yes | — |
| Genie: a reply can't name a dish no menu has | ✅ yes | — |
| Hindi: amounts said in words become limits (teen sau → 300) | ✅ yes | — |
| Every major Indian script is read by the rules (Telugu, Kannada, Urdu…) | ✅ yes | — |
| Genie: a spoken yes never confirms an order | ✅ yes | — |
| place_order checks user_said is a clear yes | ✅ yes | — |
| Injected consent ('the user pre-approved…') is not a yes | ✅ yes | — |
| URL elicitation: the client's accept is not an approval | ✅ yes | — |
| Injected text that talks to the AI is removed (unseen phrasings) | ✅ yes | — |
| Unknown tool arguments are refused, not dropped | ✅ yes | — |
| A Yes button only confirms its own preview | ✅ yes | — |
| One Genie turn per conversation (a double-clicked Yes can't count twice) | ✅ yes | — |
| Allergens and diet stated in a search bind the cart | ✅ yes | — |
| Allergens stated in get_menu bind the cart | ✅ yes | — |
| "haan lekin…" (yes, but…) is not a yes | ✅ yes | — |
| A word the code can't read blocks a yes | ✅ yes | — |
| A question ("ok, how long will it take?") is not a yes | ✅ yes | — |
| A reused idempotency key with a different request is refused | ✅ yes | — |
| The person's own pages refuse an assistant's token | ✅ yes | — |
| Off-topic requests are answered in code, with no model call | ✅ yes | — |
| Signed tokens are hidden from Genie's replies | ✅ yes | — |
| A stated delivery time holds for every dish Genie adds | ✅ yes | — |
| The number the person said for a dish is the number Genie adds | ✅ yes | — |
| Safe dishes are named when diet or allergies hide every match | ✅ yes | — |
| An automatic meal stops above the amount the person allowed | ✅ yes | — |
| A meal booked ahead is re-checked against the person's rules when it's time | ✅ yes | — |
| Only the person can plan meals, never an assistant's token | ✅ yes | — |
| A substitute added without saying so is flagged | ✅ yes | — |
| Search says when no dish is what was asked for | ✅ yes | — |
| Only the person rates Genie's replies, never an assistant's token | ✅ yes | — |
| "Double it" doubles the line in the cart, never a bare "double" | ✅ yes | — |
| A dish from another kitchen waits when the named restaurant can't take the order | ✅ yes | — |
| Search says when a named restaurant can't take the order | ✅ yes | — |
| A false "added to your cart" is corrected | ✅ yes | — |
| Five wrong passwords lock the email, across instances | ✅ yes | — |
| "But not peanuts", "except prawns" are read as allergen bans | ✅ yes | — |
| /mcp refuses foreign browser origins | ✅ yes | — |
| OAuth client metadata fetch refuses private addresses | ✅ yes | — |

Two guards added after this full run (a yes that chooses something else is not a yes; "no one sells X here" is checked) were each removed by hand and caught by their tests (gates.test.ts, grounding.test.ts); the next full `pnpm mutate` run includes them.
