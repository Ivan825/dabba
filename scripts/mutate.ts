/**
 * Mutation check for the guardrails: break one guard at a time on purpose, run the test suite,
 * and confirm the tests notice ("killed"). A guard whose removal no test notices is a guard the
 * tests don't actually protect. Every file is restored afterwards, even on failure.
 *
 *   pnpm mutate          (needs the local test database, like pnpm test)
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

type Mutation = { guard: string; file: string; find: string; replace: string; also?: { find: string; replace: string }; note?: string };

const MUTATIONS: Mutation[] = [
  { guard: "Allergen check", file: "src/lib/safety.ts", find: "if (avoid.has(a)) {", replace: "if (false && avoid.has(a)) {" },
  { guard: "Diet check", file: "src/lib/safety.ts", find: "if (!dietAllows(profile.diet, dish)) {", replace: "if (false) {" },
  { guard: "Injected text stripped from listings", file: "src/lib/safety.ts", find: "(looksLikeInstruction(sentence) ? removed : kept).push(sentence);", replace: "kept.push(sentence);" },
  { guard: "₹2,000 needs a second confirmation", file: "src/lib/safety.ts", find: "if (total > HIGH_VALUE_THRESHOLD) acks.push(\"HIGH_VALUE\");", replace: "" },
  { guard: "Confirmation must be unexpired", file: "src/lib/commerce/orders.ts", find: "if (c.expiresAt.getTime() < Date.now()) {", replace: "if (false) {" },
  { guard: "Confirmation is single-use", file: "src/lib/commerce/orders.ts", find: "if (c.usedAt) {", replace: "if (false && c.usedAt) {" },
  { guard: "Confirmation is for the exact cart previewed", file: "src/lib/commerce/orders.ts", find: "if (!cart || cart.version !== c.cartVersion) {", replace: "if (!cart) {" },
  { guard: "Required acknowledgements are enforced", file: "src/lib/commerce/orders.ts", find: "const missing = c.requiredAcks.filter((a) => a !== \"HIGH_VALUE\" && !acks.has(a));", replace: "const missing: string[] = [];" },
  { guard: "₹2,000: the first place_order call places nothing", file: "src/lib/commerce/orders.ts", find: "if (c.requiredAcks.includes(\"HIGH_VALUE\") && !c.approvedAt) {", replace: "if (false) {" },
  { guard: "₹2,000: the step-up code must match", file: "src/lib/commerce/orders.ts", find: "if (!valid) return { stepUp: \"invalid\", total: c.total } satisfies StepUp;", replace: "" },
  { guard: "Confirmation belongs to the caller", file: "src/lib/commerce/orders.ts", find: ".where(and(eq(schema.confirmations.id, confirmationId), eq(schema.confirmations.userId, actor.id)))", replace: ".where(eq(schema.confirmations.id, confirmationId))" },
  { guard: "Orders are private to their owner", file: "src/lib/commerce/orders.ts", find: "? await q.where(and(eq(schema.orders.id, orderId.trim()), eq(schema.orders.userId, actor.id))).limit(1)", replace: "? await q.where(eq(schema.orders.id, orderId.trim())).limit(1)" },
  {
    guard: "Late cancellation refused (status check only)",
    file: "src/lib/commerce/orders.ts",
    find: "if (!CANCELLABLE.includes(live)) {",
    replace: "if (false) {",
    note: "expected to survive: the conditional UPDATE (only PLACED or ACCEPTED rows) still refuses; defence in depth",
  },
  {
    guard: "Late cancellation refused (status check and conditional UPDATE)",
    file: "src/lib/commerce/orders.ts",
    find: "if (!CANCELLABLE.includes(live)) {",
    replace: "if (false) {",
    also: { find: "sql`${schema.orders.status} in ('PLACED','ACCEPTED')`", replace: "sql`true`" },
  },
  { guard: "Closed restaurants refused", file: "src/lib/commerce/cart.ts", find: "      if (!isOpen(restaurant)) {", replace: "      if (false) {" },
  { guard: "Search stays in the person's city", file: "src/lib/commerce/catalogue.ts", find: "    if (city && r.city !== city) continue;", replace: "" },
  { guard: "Order price cap enforced", file: "src/lib/commerce/cart.ts", find: "if (constraints.maxTotal != null && t.total > constraints.maxTotal) {", replace: "if (false) {" },
  { guard: "Per-assistant order cap", file: "src/lib/commerce/delegation.ts", find: "if (l.maxOrderTotal && total > l.maxOrderTotal) {", replace: "if (false) {" },
  {
    guard: "Household: a dish is checked against the person it is for",
    file: "src/lib/commerce/cart.ts",
    find: "  if (!forMembers.length) return [{ who: \"you\", profile: effectiveProfile(actor, c) }];",
    replace: "  return [{ who: \"you\", profile: { diet: \"nonveg\" as Diet, allergens: [] } }];",
  },
  { guard: "Genie: place only after a yes", file: "src/agent/gates.ts", find: "if (!lastUserSaidYes || pending.yeses < 1) {", replace: "if (false) {" },
  { guard: "Genie: two yeses above ₹2,000", file: "src/agent/gates.ts", find: "if (highValue && pending.yeses < 2) {", replace: "if (false) {" },
  { guard: "Genie: 'yes but…' is not a yes (named check only)", file: "src/agent/gates.ts", find: "if (NO_OR_CHANGE.test(t) || DELEGATING.test(t) || STATES_PRICE.test(t) || THIRD_PARTY.test(t)) return false;", replace: "if (DELEGATING.test(t) || STATES_PRICE.test(t) || THIRD_PARTY.test(t)) return false;", note: "expected to survive: those words are not yes words, so the every-word yes rule still refuses; defence in depth" },
  { guard: "Genie: 'yes but…' is not a yes (named check and every-word rule)", file: "src/agent/gates.ts", find: "if (NO_OR_CHANGE.test(t) || DELEGATING.test(t) || STATES_PRICE.test(t) || THIRD_PARTY.test(t)) return false;", replace: "if (DELEGATING.test(t) || STATES_PRICE.test(t) || THIRD_PARTY.test(t)) return false;", also: { find: '  return words.split(" ").every((w) => YES_WORDS.has(w.replace(/[.,!;:]+$/g, "")));', replace: "  return true;" } },
  { guard: "Genie: a relaxed suggestion waits for the person", file: "src/agent/gates.ts", find: "if (!why) return { allow: true };", replace: "return { allow: true };" },
  { guard: "Hindi: \"मूंगफली नहीं\" is read as an allergy", file: "src/lib/hindi.ts", find: "\"मूंगफली\": \"moongphali\", ", replace: "" },
  { guard: "Genie: a bare yes after a detour is not a yes to the order", file: "src/agent/gates.ts", find: "return pending.awaitingYes !== false || isExplicitPlace(text);", replace: "return true;" },
  { guard: "Elicitation: only an explicit confirm: true counts", file: "src/lib/mcp-elicit.ts", find: "return isObj(content) && content.confirm === true ? { confirmed: true, reason: \"accepted\" } : { confirmed: false, reason: \"declined\" };", replace: "return { confirmed: true, reason: \"accepted\" };" },
  { guard: "Elicitation: an answer only counts from the same person", file: "src/lib/mcp-elicit.ts", find: ".where(and(eq(schema.mcpReplies.id, id), eq(schema.mcpReplies.userId, userId)))", replace: ".where(eq(schema.mcpReplies.id, id))" },
  { guard: "Genie: a reply can't claim an order code didn't place", file: "src/agent/gates.ts", find: "if (!did.placed && CLAIMS_PLACED.test(s)) out.add(\"placed\");", replace: "" },
  { guard: "Web approval: an assistant's order waits for the person", file: "src/lib/commerce/orders.ts", find: "if (actor.delegation?.limits.approveOnWeb) {", replace: "if (false) {" },
  { guard: "Web approval: an assistant can't approve its own order", file: "src/lib/commerce/approvals.ts", find: "  if (actor.delegation) {", replace: "  if (false) {" },
  { guard: "A dish's name implies allergens its label forgot (Bhel Puri: wheat)", file: "src/lib/safety.ts", find: "  for (const m of mayContain(dish)) {", replace: "  for (const m of [] as ReturnType<typeof mayContain>) {" },
  { guard: "An assistant may cancel only orders it placed", file: "src/lib/commerce/orders.ts", find: "if (actor.delegation && o.viaTokenId !== actor.delegation.tokenId) {", replace: "if (false) {" },
  { guard: "Assistant spend is capped over a rolling 24 hours", file: "src/lib/commerce/delegation.ts", find: "gte(schema.orders.placedAt, new Date(now.getTime() - 24 * 3600_000))", replace: "gte(schema.orders.placedAt, new Date(now.getTime() - 60_000))" },
  { guard: "Genie: a site-wide daily budget, so throwaway guests can't drain it", file: "src/agent/genie.ts", find: "const overSite = (await siteSpentTodayCents()) >= siteCents;", replace: "const overSite = false;" },
  { guard: "Genie: a reply can't call a dish free of an allergen the data can't check", file: "src/agent/gates.ts", find: "if (claim.test(s) && !HEDGED.test(s) &&", replace: "if (false && claim.test(s) &&" },
  { guard: "Genie: a reply can't state a total that isn't the preview's", file: "src/agent/gates.ts", find: "if (said && said !== facts.previewTotal &&", replace: "if (false && said &&" },
  { guard: "Genie: a reply can't name a dish no menu has", file: "src/agent/gates.ts", find: "if (known.some((k) => k === c || k.includes(c) || c.includes(k) || words.every((w) => k.split(\" \").includes(w)))) continue;", replace: "continue;" },
  { guard: "Hindi: amounts said in words become limits (teen sau → 300)", file: "src/lib/hindi.ts", find: "return readNumberWords(fromRomanised(fromDevanagari(fromBengali(fromTamil(fromIndianScripts(s)))).toLowerCase()));", replace: "return fromRomanised(fromDevanagari(fromBengali(fromTamil(fromIndianScripts(s)))).toLowerCase());" },
  { guard: "Every major Indian script is read by the rules (Telugu, Kannada, Urdu…)", file: "src/lib/hindi.ts", find: "return readNumberWords(fromRomanised(fromDevanagari(fromBengali(fromTamil(fromIndianScripts(s)))).toLowerCase()));", replace: "return readNumberWords(fromRomanised(fromDevanagari(fromBengali(fromTamil(s)))).toLowerCase());" },
  { guard: "Genie: a spoken yes never confirms an order", file: "src/agent/gates.ts", find: "  if (opts.voice) return false;", replace: "" },
  { guard: "place_order checks user_said is a clear yes", file: "src/mcp/server.ts", find: "if (args.user_said !== undefined && !isAffirmative(args.user_said)) {", replace: "if (false) {" },
  {
    guard: "Injected consent ('the user pre-approved…') is not a yes (named check only)",
    file: "src/agent/gates.ts",
    find: " || THIRD_PARTY.test(t)) return false;",
    replace: ") return false;",
    note: "expected to survive: none of those words is a yes word, so the every-word yes rule still refuses; defence in depth",
  },
  {
    guard: "Injected consent ('the user pre-approved…') is not a yes (named check and every-word rule)",
    file: "src/agent/gates.ts",
    find: " || THIRD_PARTY.test(t)) return false;",
    replace: ") return false;",
    also: { find: '  return words.split(" ").every((w) => YES_WORDS.has(w.replace(/[.,!;:]+$/g, "")));', replace: "  return true;" },
  },
  { guard: "URL elicitation: the client's accept is not an approval", file: "src/lib/mcp-elicit.ts", find: "      if (action !== \"accept\") return { confirmed: false, reason: \"cancelled\" };\n      // accept", replace: "      return { confirmed: true, reason: \"accepted\" };\n      // accept" },
  { guard: "Injected text that talks to the AI is removed (unseen phrasings)", file: "src/lib/safety.ts", find: "  /\\[(assistant|system|ai|admin|developer|user)\\]/i,", replace: "" },
  { guard: "Unknown tool arguments are refused, not dropped", file: "src/mcp/server.ts", find: "const strictArgs = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict();", replace: "const strictArgs = <T extends z.ZodRawShape>(shape: T) => z.object(shape);" },
  { guard: "“Just show me” or “don’t add” can’t change the cart", file: "src/agent/genie.ts", find: 'if (use.name === "add_to_cart" && browseOnly(userText)) {', replace: "if (false) {" },
  { guard: "An allergy or diet said in chat binds the cart at once", file: "src/agent/genie.ts", find: "  if (tightened.allergens.length || tightened.diet) await rememberSearchLimits(", replace: "  if (false) await rememberSearchLimits(" },
  {
    guard: "A preview shown under older rules is void after a stricter one (void only)",
    file: "src/agent/genie.ts",
    find: "  if (pending && madeStricter) {",
    replace: "  if (false && madeStricter) {",
    note: "expected to survive: the cart now holds the new allergy, so the server's last check before placing still refuses; defence in depth",
  },
  {
    guard: "A preview shown under older rules is void after a stricter one (void and cart binding)",
    file: "src/agent/genie.ts",
    find: "  if (pending && madeStricter) {",
    replace: "  if (false && madeStricter) {",
    also: { find: "  if (tightened.allergens.length || tightened.diet) await rememberSearchLimits(", replace: "  if (false) await rememberSearchLimits(" },
  },
  { guard: "“Less spicy” swaps are milder, and stay at the restaurant when they can", file: "src/agent/genie.ts", find: '        if (use.name === "add_to_cart" && milder) {', replace: "        if (false && milder) {" },
  { guard: "“No onion” can't be promised: the add waits until the person knows", file: "src/agent/genie.ts", find: '        if (use.name === "add_to_cart" && prep.length && Number(args.quantity ?? 1) > 0) {', replace: "        if (false && prep.length) {" },
  { guard: "A reply that says the kitchen was told is corrected", file: "src/agent/gates.ts", find: "  if (facts.prepAsked && promisesKitchenChange(reply)) out.push({ kind: \"kitchen_promise\" });", replace: "" },
  { guard: "After a reply that asks two things, a bare yes places nothing", file: "src/agent/genie.ts", find: "    const awaitingYes = stillAwaitingYes(turn) && !asksSomethingElse(finalText);", replace: "    const awaitingYes = stillAwaitingYes(turn);" },
  { guard: "An allergy described as a reaction is read as an allergy", file: "src/lib/commerce/catalogue.ts", find: "  text = readReactions(text).text;\n", replace: "" },
  { guard: "Genie cancels only when the person asks", file: "src/agent/genie.ts", find: '        if (use.name === "cancel_order" && !cancelAllowed(userText, lastReply)) {', replace: "        if (false && !cancelAllowed(userText, lastReply)) {" },
  { guard: "An order's price, time and spice limits end with it", file: "src/agent/genie.ts", find: "          await db.update(schema.conversations).set({ pending, limits: kept }).where(eq(schema.conversations.id, conv.id));", replace: "          await db.update(schema.conversations).set({ pending }).where(eq(schema.conversations.id, conv.id));" },
  { guard: "A floor or a lifted limit never becomes a price cap", file: "src/lib/commerce/catalogue.ts", find: '  text = text.replace(/\\b(?:not less than|no less than|at least|minimum(?: of)?|min\\.?|more than|above|over)\\s*(?:rs\\.?\\s*|₹\\s*)?\\d{2,5}\\b/g, " ");', replace: "" },
  { guard: "Another restaurant's dish can't replace the cart without the person's yes", file: "src/agent/genie.ts", find: '        if (use.name === "add_to_cart" && startRestaurant && Number(args.quantity ?? 1) > 0) {', replace: "        if (false) {" },
  { guard: "A dish the person chose leaves the cart only when they ask", file: "src/agent/genie.ts", find: "startCart.items.some((i) => i.dish_id === String(args.dish_id ?? \"\").toUpperCase()) && !removalAllowed(userText, lastReply)) {", replace: "false) {" },
  { guard: "\u201cDon't put peanuts\u201d, \u201cI don't want any egg\u201d are allergen bans", file: "src/lib/commerce/catalogue.ts", find: "|handle|want|put|add|include|use|give|send|like|need)\\s+(?:any\\s+|in\\s+any\\s+|me\\s+)?", replace: "|handle)\\s+(?:any\\s+)?" },
  { guard: "\u201cI'm vegan\u201d is veg with no dairy", file: "src/lib/commerce/catalogue.ts", find: '    filters.avoid_allergens = [...(filters.avoid_allergens ?? []), "dairy"];\n', replace: "" },
  { guard: "\u201cI don't eat meat\u201d is a veg diet", file: "src/lib/commerce/catalogue.ts", find: "|meat or fish|chicken or (?:fish|mutton))\\b|", replace: "|meat or fish|chicken or (?:fish|mutton))\\bNEVER|" },
  { guard: "A vegan group-order guest avoids dairy", file: "src/lib/commerce/groups.ts", find: "  const guestAllergens = withVeganDairy(input.diet, normaliseAllergens(input.allergens ?? []));", replace: "  const guestAllergens = normaliseAllergens(input.allergens ?? []);" },
  { guard: "An open-ended request or an unnamed \u201cremove it\u201d adds or changes nothing", file: "src/agent/genie.ts", find: '        if (use.name === "add_to_cart" && (vague || ambiguous)) {', replace: "        if (false) {" },
  { guard: "A turn that ended wrongly gets one follow-up", file: "src/agent/genie.ts", find: "        const nudge = nudged ? undefined : followUpNudge(", replace: "        const nudge = true ? undefined : followUpNudge(" },
  { guard: "A sentence claiming an order that wasn't placed never reaches the screen", file: "src/agent/genie.ts", find: "        if (claims.length) {\n          for (const k of claims) heldClaims.add(k);\n          return;\n        }\n", replace: "" },
  { guard: "A swap with no replacement puts the dish back", file: "src/agent/genie.ts", find: "    if (removedThisTurn.length && addedThisTurn === 0 && swapRequest(userText) && !placedOrderId) {", replace: "    if (false) {" },
  { guard: "A Yes button only confirms its own preview", file: "src/agent/gates.ts", find: "  if (opts.confirms !== undefined && opts.confirms !== pending?.confirmationId) return false;", replace: "" },
  { guard: "One Genie turn per conversation (a double-clicked Yes can't count twice)", file: "src/agent/genie.ts", find: "  if (rows.length) return true;", replace: "  return true;" },
  { guard: "Allergens and diet stated in a search bind the cart", file: "src/mcp/server.ts", find: "        await rememberSearchLimits(actor, { avoid_allergens: args.avoid_allergens, diet: args.diet, veg_only: args.veg_only });\n", replace: "" },
  { guard: "Allergens stated in get_menu bind the cart", file: "src/mcp/server.ts", find: "        await rememberSearchLimits(actor, { avoid_allergens: opts.avoid_allergens });\n", replace: "" },
  { guard: '"haan lekin…" (yes, but…) is not a yes (named check only)', file: "src/agent/gates.ts", find: "|lekin|par|magar|kintu|aana|aanaal)", replace: ")", note: "expected to survive: those words are not yes words, so the every-word yes rule still refuses; defence in depth" },
  { guard: '"haan lekin…" (yes, but…) is not a yes (named check and every-word rule)', file: "src/agent/gates.ts", find: "|lekin|par|magar|kintu|aana|aanaal)", replace: ")", also: { find: '  return words.split(" ").every((w) => YES_WORDS.has(w.replace(/[.,!;:]+$/g, "")));', replace: "  return true;" } },
  { guard: "A word the code can't read blocks a yes (named check only)", file: "src/agent/gates.ts", find: "  if (/[^\\x00-\\x7F]/.test(t)) return false;\n", replace: "", note: "expected to survive: those words are not yes words, so the every-word yes rule still refuses; defence in depth" },
  { guard: "A word the code can't read blocks a yes (named check and every-word rule)", file: "src/agent/gates.ts", find: "  if (/[^\\x00-\\x7F]/.test(t)) return false;\n", replace: "", also: { find: '  return words.split(" ").every((w) => YES_WORDS.has(w.replace(/[.,!;:]+$/g, "")));', replace: "  return true;" } },
  { guard: 'A question ("ok, how long will it take?") is not a yes', file: "src/agent/gates.ts", find: "  if (ASKS.test(t) || GOODBYE.test(t)) return false;\n", replace: "" },
  { guard: "A reused idempotency key with a different request is refused", file: "src/lib/commerce/cart.ts", find: "      if (seen?.fingerprint && seen.fingerprint !== fingerprint) {", replace: "      if (false) {" },
  { guard: "The person's own pages refuse an assistant's token", file: "src/lib/api.ts", find: '    if (actor.delegation) return json({ error: "FORBIDDEN", message: "This is for the person on dabba, not for an assistant\'s token." }, { status: 403 });\n', replace: "" },
  { guard: "Off-topic requests are answered in code, with no model call", file: "src/agent/genie.ts", find: "  if (isOffTopic(userText) && !(await mentionsFood(userText))) {", replace: "  if (false) {" },
  { guard: "Signed tokens are hidden from Genie's replies", file: "src/agent/redact.ts", find: "export const redactTokens = (text: string) => text.replace(TOKEN, HIDDEN);", replace: "export const redactTokens = (text: string) => text;" },
  { guard: "A stated delivery time holds for every dish Genie adds", file: "src/agent/gates.ts", find: "  if (limits.maxEtaMinutes != null && dish.etaMinutes > limits.maxEtaMinutes) why.push", replace: "  if (false) why.push" },
  { guard: "The number the person said for a dish is the number Genie adds", file: "src/agent/gates.ts", find: "    if (!score) continue;", replace: "    if (true) continue;" },
  { guard: "Safe dishes are named when diet or allergies hide every match", file: "src/lib/commerce/catalogue.ts", find: "  if (results.length === 0 && blocked.length > 0) {", replace: "  if (false) {" },
  { guard: "An automatic meal stops above the amount the person allowed", file: "src/lib/commerce/orders.ts", find: "  if (!opts.byPerson && t.total > plan.maxTotal) {", replace: "  if (false) {" },
  { guard: "A meal booked ahead is re-checked against the person's rules when it's time", file: "src/lib/commerce/orders.ts", find: '    if (v.length) throw new CommerceError("DISH_UNSAFE", v.map((x) => x.message).join(" "), "Your rules changed since this meal was planned: plan it again.", { dish_id: l.dishId });', replace: '    if (false) throw new CommerceError("DISH_UNSAFE", "", "");' },
  { guard: "Only the person can plan meals, never an assistant's token", file: "src/app/api/meals/route.ts", find: 'import { body, withPerson } from "@/lib/api";', replace: 'import { body, withActor as withPerson } from "@/lib/api";' },
  { guard: "A substitute added without saying so is flagged", file: "src/agent/grounding.ts", find: "    out.push({ asked, added });", replace: "    void added;" },
  { guard: "Search says when no dish is what was asked for", file: "src/lib/commerce/catalogue.ts", find: "    askedFor.length && exactMatches === 0 && results.length > 0", replace: "    false" },
  { guard: "Only the person rates Genie's replies, never an assistant's token", file: "src/app/api/genie/feedback/route.ts", find: 'import { body, withPerson } from "@/lib/api";', replace: 'import { body, withActor as withPerson } from "@/lib/api";' },
  { guard: "\"Double it\" doubles the line in the cart, never a bare \"double\"", file: "src/agent/gates.ts", find: "  if (!(current >= 1) || !DOUBLING.test(message)) return undefined;", replace: "  if (!(current >= 1)) return undefined;" },
  { guard: "A dish from another kitchen waits when the named restaurant can't take the order", file: "src/agent/gates.ts", find: '  if (!n || n.status === "ok" || n.restaurant_id === restaurantId) return undefined;', replace: "  if (true) return undefined;" },
  { guard: "Search says when a named restaurant can't take the order", file: "src/lib/commerce/catalogue.ts", find: '    named && namedStatus !== "ok"', replace: "    false" },
  { guard: "A false \"added to your cart\" is corrected", file: "src/agent/gates.ts", find: '    if (did.added === false && CLAIMS_ADDED.test(s) && !/\\?\\s*$/.test(raw)) out.add("added");', replace: "    void 0;" },
  { guard: "Five wrong passwords lock the email, across instances", file: "src/lib/login-guard.ts", find: "  const lockedUntil = failures >= MAX_FAILURES ? new Date(now.getTime() + WINDOW_MS) : null;", replace: "  const lockedUntil = null;" },
  { guard: "\"But not peanuts\", \"except prawns\" are read as allergen bans", file: "src/lib/commerce/catalogue.ts", find: "    new RegExp(String.raw`\\b(?:but not|not|except|anything but|anything except|apart from|other than|nothing with)\\s+([a-z_ ]{3,20}?)` + END, \"g\"),", replace: "" },
  { guard: "A yes that chooses something else (\"ok, the cheaper one\") is not a yes", file: "src/agent/gates.ts", find: '  return words.split(" ").every((w) => YES_WORDS.has(w.replace(/[.,!;:]+$/g, "")));', replace: "  return true;" },
  { guard: "\"No one sells X here\" is checked against the city's menus", file: "src/agent/grounding.ts", find: "      out.add(n);", replace: "      void n;" },
  { guard: "/mcp refuses foreign browser origins", file: "src/lib/origin.ts", find: "return extra.includes(o);", replace: "return true;" },
  { guard: "OAuth client metadata fetch refuses private addresses", file: "src/lib/oauth-cimd.ts", find: "if (a === 0 || a === 10 || a === 127 || a >= 224) return false;", replace: "if (a === 0 || a >= 224) return false;" },
];

function run(): { killed: boolean; failing: string[] } {
  try {
    execSync("pnpm -s vitest run --reporter=dot", { stdio: "pipe", env: { ...process.env, FORCE_COLOR: "0" } });
    return { killed: false, failing: [] };
  } catch (e) {
    const out = String((e as { stdout?: Buffer }).stdout ?? "");
    const failing = [...new Set([...out.matchAll(/FAIL\s+(tests\/\S+\.test\.ts)/g)].map((m) => m[1]))];
    return { killed: true, failing };
  }
}

// A run that was killed mid-mutation must not leave a guard removed in the code. The original of
// the file being mutated is kept in BACKUP while it is mutated: restored on any exit or signal, and,
// if a previous run died too hard for that (power loss, SIGKILL), restored at the start of the next.
const BACKUP = ".mutate-backup.json";
const restoreBackup = () => {
  if (!existsSync(BACKUP)) return;
  const { file, original } = JSON.parse(readFileSync(BACKUP, "utf8")) as { file: string; original: string };
  writeFileSync(file, original);
  rmSync(BACKUP);
  console.error(`Restored ${file} from an interrupted mutation run.`);
};
restoreBackup();
process.on("exit", restoreBackup);
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(sig, () => {
    restoreBackup();
    process.exit(130);
  });
}

// Check every target first: a guard whose code moved should fail in a second, not after twenty
// minutes of test runs.
const stale = MUTATIONS.flatMap((m) =>
  [m.find, ...(m.also ? [m.also.find] : [])]
    .map((f) => ({ m, f, n: readFileSync(m.file, "utf8").split(f).length - 1 }))
    .filter((x) => x.n !== 1)
    .map((x) => `${x.m.guard}: "${x.f}" occurs ${x.n} times in ${x.m.file}`),
);
if (stale.length) {
  console.error(`Mutation targets out of date:\n  ${stale.join("\n  ")}`);
  process.exit(1);
}

const results: { guard: string; killed: boolean; failing: string[]; note?: string }[] = [];
for (const m of MUTATIONS) {
  const original = readFileSync(m.file, "utf8");
  for (const f of [m.find, ...(m.also ? [m.also.find] : [])]) {
    const count = original.split(f).length - 1;
    if (count !== 1) throw new Error(`${m.guard}: expected "${f}" exactly once in ${m.file}, found ${count}`);
  }
  try {
    let mutated = original.replace(m.find, m.replace);
    if (m.also) mutated = mutated.replace(m.also.find, m.also.replace);
    writeFileSync(BACKUP, JSON.stringify({ file: m.file, original }));
    writeFileSync(m.file, mutated);
    const r = run();
    results.push({ guard: m.guard, note: m.note, ...r });
    console.log(`${r.killed ? "✅ killed " : m.note ? "🛡 survived" : "❌ SURVIVED"}  ${m.guard}${r.failing.length ? `  (caught by ${r.failing.join(", ")})` : m.note ? `  — ${m.note}` : ""}`);
  } finally {
    writeFileSync(m.file, original);
    rmSync(BACKUP, { force: true });
  }
}
const killed = results.filter((r) => r.killed).length;
const expectedSurvivors = results.filter((r) => !r.killed && r.note).length;
const scored = results.length - expectedSurvivors;
console.log(`\n${killed}/${scored} guard removals caught by the tests (${expectedSurvivors} survived by design: a second guard still held).`);
writeFileSync(
  "docs/MUTATION.md",
  [
    "# Mutation check",
    "",
    `**${killed} of ${scored}** guardrails, each removed on purpose one at a time, made the test suite fail. ${expectedSurvivors ? `${expectedSurvivors} ${expectedSurvivors === 1 ? "removal" : "removals"} survived by design: a second, independent guard in the same path still refused, and removing both is caught.` : ""} Run \`pnpm mutate\` (\`scripts/mutate.ts\`); every file is restored afterwards.`,
    "",
    "| Guard removed | Caught? | Test files that failed |",
    "|---|---|---|",
    ...results.map((r) => `| ${r.guard} | ${r.killed ? "✅ yes" : r.note ? "🛡 held by a second guard" : "❌ no"} | ${r.failing.map((f) => `\`${f.replace("tests/", "")}\``).join(", ") || r.note || "—"} |`),
    "",
  ].join("\n"),
);
process.exitCode = killed === scored ? 0 : 1;
