/**
 * Genie: Twiggy's own ordering agent. It is an MCP client of the same Twiggy MCP server
 * that Claude Desktop or Cursor connect to (in-process here), so it uses exactly the same
 * tools, schemas and server-side guardrails. On top of those, its code adds the checks
 * only a first-party app can make: it reads what the person typed, so it knows whether
 * they actually said yes.
 */
import { modelReadAllergens } from "./allergy-reader";
import { budgetKind, limitsFor } from "./budget";
import { ownModelFor, type OwnModel } from "@/lib/own-model";
import { SHORT_TOOL_DESCRIPTIONS } from "./short-tools";
import { CompatError, compatComplete, compatConfigured, forAnthropic, type Msg as CompatMsg, type Tool as CompatTool } from "./openai-compat";
import { normaliseIndic } from "@/lib/hindi";
import { ENGLISH_NAME, translate, type Lang } from "@/lib/i18n/dictionary";
import { inr } from "@/lib/money";
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessageParam, BetaToolResultBlockParam, BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { and, asc, eq, isNull, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { PendingConfirmation, SessionLimits } from "@/db/schema";
import type { Actor } from "@/lib/commerce/users";
import { logGuardrail, confirmAllergies } from "@/lib/commerce/users";
import { createTwiggyServer } from "@/mcp/server";
import { cityWeather, istNow, mealSlot, suggestionHint, usualOrders } from "./context";
import { onlyLooked, replyFromTools } from "./after-failure";
import { falseUnavailable, numbersIn, silentSubstitutes, unseenFacts } from "./grounding";
import { tokenRedactor } from "./redact";
import { basicReply } from "./fallback";
import { applyMessageLimits, limitsFromTurn, priceQuestion, decidePlace, decideRelaxedAdd, isAffirmative, isEditAttempt, limitsFromMessage, stillAwaitingYes, replyContradictions, yesConfirmsPreview, type Contradiction, isOffTopic, OFF_TOPIC_REPLY, decideStatedFit, statedQuantity, alreadyOnProfile, relativeQuantity, restaurantSwap, browseOnly, tightenedLimits, asksMilder, allowsOtherRestaurant, decideMilderSwap, type MilderRef, preparationRequests, onlyOnionGarlic, decidePrepAdd, asksSomethingElse, cancelAllowed, agreesToSwitch, removalAllowed, openEnded, ambiguousEdit, followUpNudge, wantsOrder, swapRequest, writtenScript, writesHinglish, unsavedPerson, retractedAllergens, pickedCount, laterTime, admitsUnnamedAllergy, unbackedClaims, referencedOption, searchArgsFor, uncoveredPlates, DROPS_GROUP_DIETS, howManyFor, differentCount, bareYesTarget, CLEARS_ALLERGY_HOLD, unfitOffers, statusClaimMismatch, type ClaimKind } from "./gates";
import { addToCart, clearStaleCartRules, forgetChatAllergens, rememberSearchLimits, setCartPriceCap, viewCart } from "@/lib/commerce/cart";
import { dishCourse, interpretQuery, loadCatalogue, mentionsFood, namedRestaurants, dishView, getDish, getRestaurant, readReactions, RECOGNISED_ALLERGENS } from "@/lib/commerce/catalogue";
import { type Diet, dishViolations, normaliseAllergens, stricterDiet, uncheckedAllergens } from "@/lib/safety";
import { addUsage, costUsd, emptyUsage, type Usage } from "./pricing";
import { GENIE_SYSTEM } from "./prompt";

/**
 * Sonnet 5.5: the rules live in code and tools, so the model changes cost and speed, not what can be
 * ordered (Sonnet scored 40/40, 0 violations on the same intents as Opus). Half Opus's price.
 */
export const DEFAULT_GENIE_MODEL = "claude-sonnet-5-5";
export const GENIE_MODEL = process.env.GENIE_MODEL || DEFAULT_GENIE_MODEL;
const EFFORT = (process.env.GENIE_EFFORT as "low" | "medium" | "high" | undefined) || "low";
const MAX_STEPS = 12;
const MAX_TOOLS_PER_REPLY = 8;
const BETAS = ["server-side-fallback-2026-07-01", "mid-conversation-system-clear-at-2026-08-21"];

/** One step of a turn, for "How this reply was made": model calls, tool calls, guards, follow-ups, held claims. */
export type TraceStep =
  | { kind: "model"; provider: "claude" | "other" | "own"; ms: number; tokens_in: number; tokens_out: number }
  | { kind: "tool"; name: string; ms: number; ok: boolean; guarded?: string }
  | { kind: "guard"; code: string }
  | { kind: "follow_up"; text: string }
  | { kind: "held"; claim: string };

export type GenieEvent =
  | { type: "conversation"; id: string }
  | { type: "text"; delta: string }
  /** The text streamed in this step was working notes before tool calls, not the reply. */
  | { type: "narration"; text: string }
  | { type: "tool_start"; id: string; name: string; input: unknown }
  | { type: "tool_result"; id: string; name: string; ok: boolean; result: unknown; ms: number; guarded?: string }
  | { type: "cart"; cart: unknown }
  | { type: "preview"; preview: unknown; yesesNeeded: number }
  | { type: "order"; order: unknown }
  | { type: "limits"; limits: SessionLimits }
  | { type: "notice"; level: "info" | "warn"; message: string; add_person?: string }
  | { type: "done"; usage: Usage; costUsd: number; ms: number; toolCalls: number; trace?: TraceStep[] }
  | { type: "error"; message: string };

export type TurnResult = {
  conversationId: string;
  text: string;
  toolCalls: { name: string; input: unknown; ok: boolean; result: unknown }[];
  usage: Usage;
  costUsd: number;
  ms: number;
  placedOrderId?: string;
  blockedPlace: number;
  /** Set when the model provider failed (rate limit, outage), so evals can tell it from an agent mistake. */
  infraError?: string;
};

type StepMessage = { content: Anthropic.Beta.Messages.BetaContentBlock[]; stop_reason: string | null; usage: Parameters<typeof addUsage>[1] };

/**
 * One model reply. Anthropic by default; the OpenAI-compatible model (openai-compat.ts) when that
 * is chosen or Anthropic has just refused for billing, in which case this same step is retried there.
 */
async function modelStep(a: {
  messages: BetaMessageParam[];
  tools: BetaToolUnion[];
  signal?: AbortSignal;
  show: (delta: string) => void;
  onCompat: (provider: string) => void;
  noTextYet: () => boolean;
  own?: OwnModel | null;
}): Promise<StepMessage> {
  // With their own key, the person's turns go to their model (the shared ones step in if it fails).
  if (!a.own && !compatModelActive()) {
    // Silence from Claude for too long, with another model available: hand the step over to it.
    const canSwitch = compatConfigured();
    const stall = new AbortController();
    let stalled = false;
    const timer = canSwitch
      ? setTimeout(() => {
          stalled = true;
          stall.abort();
        }, Number(process.env.LLM_STALL_MS) || 15_000)
      : undefined;
    try {
      const stream = client().beta.messages.stream(
        {
          model: GENIE_MODEL,
          max_tokens: 8000,
          system: GENIE_SYSTEM,
          tools: a.tools,
          messages: forAnthropic(a.messages),
          cache_control: { type: "ephemeral" },
          output_config: { effort: EFFORT },
          betas: BETAS,
          ...(GENIE_MODEL.startsWith("claude-opus-5") || GENIE_MODEL.startsWith("claude-sonnet-5-5") ? { fallbacks: "default" as const } : {}),
        },
        { signal: a.signal ? AbortSignal.any([a.signal, stall.signal]) : stall.signal },
      );
      stream.on("streamEvent", () => clearTimeout(timer));
      stream.on("text", a.show);
      return await stream.finalMessage();
    } catch (e) {
      if (a.signal?.aborted) throw e;
      // Out of credit, key refused, or silent too long: use the other model for a while, starting with this step.
      if (!(a.noTextYet() && compatConfigured() && (billingProblem(e) || stalled))) throw e;
      anthropicDownUntil = Date.now() + (stalled ? 10 : 30) * 60_000;
    } finally {
      clearTimeout(timer);
    }
  }
  const reply = await compatComplete({ system: GENIE_SYSTEM, messages: a.messages as unknown as CompatMsg[], tools: a.tools as unknown as CompatTool[], signal: a.signal, own: a.own ?? undefined });
  a.onCompat(reply.provider);
  const text = reply.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("");
  if (text) a.show(text);
  return reply as unknown as StepMessage;
}

/** Anthropic refused for billing or credentials (credit used up, key revoked): not worth retrying for a while. */
function billingProblem(e: unknown) {
  return e instanceof Anthropic.APIError && (e.status === 401 || e.status === 402 || e.status === 403 || (e.status === 400 && /credit balance|billing/i.test(e.message)));
}
let anthropicDownUntil = 0;
/** Use the OpenAI-compatible model: chosen, no Anthropic key, or Anthropic recently refused for billing. */
export function compatModelActive() {
  return compatConfigured() && (process.env.GENIE_PROVIDER === "compat" || !process.env.ANTHROPIC_API_KEY || anthropicDownUntil > Date.now());
}

let anthropic: Anthropic | null = null;
function client() {
  // A stalled stream is retried rather than hanging the chat: 60 s per attempt, two retries.
  anthropic ??= new Anthropic({ timeout: 60_000, maxRetries: 2 });
  return anthropic;
}

// ─── Conversation storage (append-only) ──────────────────────────────────────

async function loadConversation(actor: Actor, conversationId?: string) {
  if (conversationId) {
    const [c] = await db
      .select()
      .from(schema.conversations)
      .where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, actor.id)))
      .limit(1);
    if (c) {
      const rows = await db
        .select()
        .from(schema.conversationMessages)
        .where(eq(schema.conversationMessages.conversationId, c.id))
        .orderBy(asc(schema.conversationMessages.seq));
      return { conv: c, messages: rows.map((r) => JSON.parse(r.content) as BetaMessageParam), nextSeq: rows.length };
    }
  }
  const [c] = await db.insert(schema.conversations).values({ userId: actor.id }).returning();
  // A new chat starts from the profile: rules said in an earlier chat don't carry over to an empty cart.
  if (!actor.delegation) await clearStaleCartRules(actor);
  return { conv: c, messages: [] as BetaMessageParam[], nextSeq: 0 };
}

async function append(conversationId: string, seq: number, m: BetaMessageParam) {
  // Store the whole message (including fields like clear_at) exactly as sent, so replays match.
  await db.insert(schema.conversationMessages).values({ conversationId, seq, role: m.role, content: JSON.stringify(m) });
}

// ─── Spend guard ─────────────────────────────────────────────────────────────

const istDay = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

async function spentTodayCents(userId: string) {
  const [r] = await db
    .select({ micro: schema.llmUsage.costMicroUsd })
    .from(schema.llmUsage)
    .where(and(eq(schema.llmUsage.userId, userId), eq(schema.llmUsage.day, istDay())));
  return (r?.micro ?? 0) / 10_000;
}

/** Genie's spend today across every account, so many throwaway guests can't drain the demo's budget. */
/**
 * "Biryani from Spice Route 12 and dosa from Dosa Point 32": a dabba holds one restaurant, so this
 * is two orders. Genie says so, builds and previews the first, and starts the second only once the
 * first is placed or set aside; it never empties the first cart to make room.
 */
export function twoKitchensLine(names: readonly string[]): string {
  if (names.length < 2) return "";
  return `\nThey asked for food from ${names.length} restaurants (${names.join(", ")}). A dabba holds one restaurant per order, so this is ${names.length} separate orders, each with its own delivery fee, preview and yes. Say that in one short line. Search each restaurant on its own, build and preview the first order; once it is placed (or they say to skip it), build and preview the next. Never empty one restaurant's dabba to make room for another's.`;
}

/**
 * "Two veg and two non veg", "my wife wants something veg", "she's vegan": a diet for one person's
 * plate. It doesn't hide the chicken biryani the person asked for, so Genie is told to include a dish
 * that fits that person and to say which plate is theirs.
 */
export function groupDietLine(userText: string): string {
  const diets = interpretQuery(userText, {}).filters.group_diets ?? [];
  if (!diets.length) return "";
  const label = (d: string) => (d === "vegan" ? "vegan (veg with no dairy)" : d === "jain" ? "Jain (veg, no onion, garlic or root vegetables)" : "vegetarian");
  return `\nPart of the group is ${diets.map(label).join(" and part ")}. That is a rule for their plate, not for the whole order: keep what the others asked for, and include at least one dish that fits them (search with that diet and use its labels). In the preview, say which dish is for them.`;
}

export async function siteSpentTodayCents() {
  const [r] = await db
    .select({ micro: sql<number>`coalesce(sum(${schema.llmUsage.costMicroUsd}), 0)::bigint` })
    .from(schema.llmUsage)
    .where(eq(schema.llmUsage.day, istDay()));
  return Number(r?.micro ?? 0) / 10_000;
}

async function recordSpend(userId: string, u: Usage, usd: number) {
  await db
    .insert(schema.llmUsage)
    .values({ userId, day: istDay(), inputTokens: u.input + u.cacheRead + u.cacheWrite, outputTokens: u.output, costMicroUsd: Math.round(usd * 1_000_000) })
    .onConflictDoUpdate({
      target: [schema.llmUsage.userId, schema.llmUsage.day],
      set: {
        inputTokens: sql`${schema.llmUsage.inputTokens} + excluded.input_tokens`,
        outputTokens: sql`${schema.llmUsage.outputTokens} + excluded.output_tokens`,
        costMicroUsd: sql`${schema.llmUsage.costMicroUsd} + excluded.cost_micro_usd`,
      },
    });
}

// ─── Per-turn context, sent as a system message that clears after this turn ──

async function turnContext(actor: Actor, limits: SessionLimits, pending: PendingConfirmation | null, saidYes: boolean, yesAfterDetour = false, yesByVoice = false) {
  const now = istNow();
  const slot = mealSlot(now.hour);
  const [weather, usual] = await Promise.all([cityWeather(actor.address.city), usualOrders(actor)]);
  const lines = [
    `Person: ${actor.name}. Diet: ${actor.diet}. Allergies: ${actor.allergens.length ? actor.allergens.join(", ") : "none"}. Default budget: ${inr(actor.defaultBudget)}. Delivers to: ${actor.address.line}.`,
    `Local time ${now.label} IST (${slot})${weather ? `; ${actor.address.city} weather: ${weather.temperatureC}°C, ${weather.description}` : ""}. If the person asks for ideas: ${suggestionHint(slot, weather)}.`,
  ];
  if (actor.household.length) {
    lines.push(
      `Household (they may order for these people): ${actor.household.map((m) => `${m.name} (${m.diet}${m.allergens.length ? `, no ${m.allergens.join("/")}` : ""})`).join("; ")}. When a dish is for one of them, pass for_member with their name to search_restaurants, get_menu and add_to_cart; their rules then apply to that dish.`,
    );
  }
  if (actor.preferences.spiceComfort) {
    lines.push(
      `Learned from ${actor.preferences.spiceRatings ?? 1} rating(s): comfortable up to spice ${actor.preferences.spiceComfort}/5. When they don't ask for a spice level, prefer dishes at or below it (pass max_spice) and mention it briefly; if they ask for spicier, do as asked.`,
    );
  }
  if (usual.length) {
    lines.push(`Their usual: ${usual.map((u) => `${u.name} from ${u.restaurant} (${u.restaurantId}, ${u.dishId}, ordered ${u.times}×)`).join("; ")}. Offer it when they ask for "the usual" or want ideas.`);
  }
  if (limits.avoidAllergens?.length || limits.maxTotal) {
    lines.push(
      `Limits stated in this conversation, applied by code: allergens and diet to every search, menu and add; the budget to every add (as the order's total) and to every search (as what is left of it after the dabba's current total); menus show every price, so check a dish against what's left before offering it: ${[
        limits.avoidAllergens?.length ? `avoid ${limits.avoidAllergens.join(", ")}` : "",
        limits.maxTotal ? `order total at most ${inr(limits.maxTotal)}` : "",
        limits.diet ? `${limits.diet} for this order` : "",
      ]
        .filter(Boolean)
        .join("; ")}.`,
    );
  }
  const unchecked = uncheckedAllergens([...actor.allergens, ...(limits.avoidAllergens ?? []), ...actor.household.flatMap((m) => m.allergens)]);
  if (unchecked) {
    lines.push(`Cannot be checked: ${unchecked.allergens.join(", ")}. The menu data doesn't record these, so never call a dish free of them; say so once and suggest checking with the restaurant.`);
  }
  if (pending) {
    lines.push(
      saidYes
        ? `The person just said yes to the preview (confirmation ${pending.confirmationId}, ${inr(pending.total)}). ${pending.total > 2000 && pending.yeses < 2 ? "It is above ₹2,000: ask once more, stating the amount." : "You may place it now."}`
        : yesByVoice
          ? `The person said yes by voice. Speech recognition can mishear, so in code a spoken yes never confirms an order (${inr(pending.total)} preview still waiting). Ask them to tap "Yes, place it" or type yes.`
          : yesAfterDetour
          ? `The person said yes, but your last message was about something else, so in code it is NOT a yes to the order preview (${inr(pending.total)}). Answer what they agreed to; if you want to place the order, ask about the order itself.`
          : `An order preview (${inr(pending.total)}) is waiting for the person's yes. Do not place it unless they say yes.`,
    );
  }
  return lines.join("\n");
}

// ─── The turn ────────────────────────────────────────────────────────────────

export async function runGenieTurn(opts: {
  actor: Actor;
  conversationId?: string;
  userText: string;
  emit?: (e: GenieEvent) => void;
  signal?: AbortSignal;
  /** The message came from speech recognition. Voice can mishear, so it never confirms an order. */
  voice?: boolean;
  /** The message is a tap on a preview's Yes button: the id of that preview. */
  confirms?: string;
  /** No model is available (no API key): answer with code-only search. */
  basicOnly?: boolean;
  /** The language the person picked for the website; Genie answers in it unless they write in another. */
  lang?: Lang;
}): Promise<TurnResult> {
  const { actor, emit: emitOut = () => {}, signal } = opts;
  // The turn's steps, sent with "done" so the chat can show how the reply was made.
  const trace: TraceStep[] = [];
  const emit = (e: GenieEvent) => {
    if (e.type === "tool_result") trace.push({ kind: "tool", name: e.name, ms: e.ms, ok: e.ok, ...(e.guarded ? { guarded: e.guarded } : {}) });
    emitOut(e);
  };
  const guard = (...a: Parameters<typeof logGuardrail>) => {
    trace.push({ kind: "guard", code: a[1] });
    return logGuardrail(...a);
  };
  // A code-only answer's search, shown like any search: the chat draws dish cards from it, and
  // their Add goes through the cart's usual checks.
  const showBasicSearch = (input: Record<string, unknown>, result: unknown) => {
    emit({ type: "tool_start", id: "basic_search", name: "search_restaurants", input });
    emit({ type: "tool_result", id: "basic_search", name: "search_restaurants", ok: true, result, ms: 0, guarded: "basic mode" });
  };
  const lang: Lang = opts.lang ?? "en";
  const started = Date.now();
  const userText = opts.userText.trim().slice(0, 2000);
  const usage = emptyUsage();
  const toolCalls: TurnResult["toolCalls"] = [];
  let finalText = "";
  let usedCompat = false;
  // A reply written by code from the database (the model failed): nothing in it to check against the model.
  let codeWrote = false;
  let placedOrderId: string | undefined;
  let blockedPlace = 0;
  // What this turn did, to decide whether the preview is still the open question afterwards.
  const turn = { previewShown: false, askedAgain: false, countedYes: false, wanderedOff: false };
  // Dishes offered this turn only as "closest if you relax": the person must agree before one is added.
  const relaxOffered = new Map<string, string>();
  let cancelledThisTurn = false;
  let infraError: string | undefined;

  // One turn per conversation at a time, taken before the conversation is read: a double-clicked
  // Yes (or a second tab) can't count as the second yes above ₹2,000 or act on a stale preview.
  if (opts.conversationId && !(await claimConversation(actor, opts.conversationId))) {
    await guard(actor.id, "GENIE_TURN_BUSY", "genie", { conversation: opts.conversationId });
    const message = "Genie is still answering your last message. Nothing from this one was read; send it again once the reply is in.";
    emit({ type: "error", message });
    return { conversationId: opts.conversationId, text: message, toolCalls, usage, costUsd: 0, ms: Date.now() - started, blockedPlace: 0 };
  }
  const { conv, messages, nextSeq } = await loadConversation(actor, opts.conversationId);

  const firstTurn = messages.length === 0;
  // The person's own model key, if they set one (src/lib/own-model.ts).
  const ownModel = await ownModelFor(actor.id).catch(() => null);
  // Genie's last words before this message: "Shall I cancel order …?" makes a bare yes mean cancel.
  const lastReply = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role !== "assistant") continue;
      const text = typeof m.content === "string" ? m.content : m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" ");
      if (text.trim()) return text;
    }
    return "";
  })();
  if (!opts.conversationId) await claimConversation(actor, conv.id);
  let seq = nextSeq;
  emit({ type: "conversation", id: conv.id });

  // Code, homework, poems, markets, medical or legal advice with no food in sight: a fixed answer,
  // no model call (and none of the shared budget spent on it).
  if (isOffTopic(userText) && !(await mentionsFood(userText))) {
    await guard(actor.id, "GENIE_OFF_TOPIC", "genie");
    emit({ type: "text", delta: OFF_TOPIC_REPLY });
    emit({ type: "done", usage, costUsd: 0, ms: Date.now() - started, toolCalls: 0 });
    await releaseConversation(conv.id);
    return { conversationId: conv.id, text: OFF_TOPIC_REPLY, toolCalls, usage, costUsd: 0, ms: Date.now() - started, blockedPlace };
  }

  // Daily caps: per account (guests get half), and across the whole site, where guests stop at
  // their share so the rest stays for signed-in people and eval tokens (src/agent/budget.ts).
  const kind = budgetKind(actor.email);
  const caps = limitsFor(kind);
  const overSite = (await siteSpentTodayCents()) >= caps.siteCents;
  const overAccount = !overSite && (await spentTodayCents(actor.id)) >= caps.accountCents;
  if (opts.basicOnly || overSite || overAccount) {
    // No model this turn: answer in code instead of going quiet (see src/agent/fallback.ts).
    await guard(actor.id, opts.basicOnly ? "GENIE_NO_MODEL" : overSite ? "GENIE_SITE_BUDGET" : "GENIE_ACCOUNT_BUDGET", "genie");
    const why = opts.basicOnly
      ? "Genie's model isn't configured on this server"
      : overSite
        ? kind === "guest"
          ? "Genie's guest allowance on the public demo is used up for today (the rest is kept for signed-in accounts); sign up to keep chatting with the full Genie"
          : "Genie is resting for today on the public demo, the shared daily budget is used up"
        : "the usage limit for this account is reached for today";
    const limitsNow = applyMessageLimits(conv.limits ?? {}, limitsFromTurn(userText, lastReply)).limits;
    const text = await basicReply(actor, userText, limitsNow, conv.pending ?? null, why, showBasicSearch);
    emit({ type: "text", delta: text });
    emit({ type: "done", usage, costUsd: 0, ms: Date.now() - started, toolCalls: 0 });
    await releaseConversation(conv.id);
    return { conversationId: conv.id, text, toolCalls, usage, costUsd: 0, ms: Date.now() - started, blockedPlace };
  }

  // 1. Code reads the message before the model does: stated limits and whether it is a yes.
  // A yes only confirms the preview if the preview was the open question (see yesConfirmsPreview).
  const pendingBefore: PendingConfirmation | null = conv.pending ?? null;
  // A spoken yes never confirms an order: speech recognition can mishear ("yes" for "no, wait").
  const yesByVoice = !!opts.voice && !!pendingBefore && isAffirmative(userText);
  const saidYes = yesConfirmsPreview(pendingBefore, userText, { voice: opts.voice, confirms: opts.confirms });
  if (opts.confirms && opts.confirms !== pendingBefore?.confirmationId) {
    await guard(actor.id, "STALE_YES_BUTTON", "genie", { tapped: opts.confirms, pending: pendingBefore?.confirmationId ?? null });
    emit({ type: "notice", level: "warn", message: "That Yes was for an older preview, so nothing was ordered. Check the latest one." });
  }
  const yesAfterDetour = !!pendingBefore && !saidYes && !yesByVoice && isAffirmative(userText);
  if (yesByVoice) {
    await guard(actor.id, "VOICE_YES_IGNORED", "genie");
    emit({ type: "notice", level: "info", message: "A spoken yes doesn't place orders. Tap “Yes, place it” or type yes." });
  }
  turn.countedYes = saidYes;
  // "I'm not allergic to gluten, I was just asking": a chat-only allergy is taken back by the
  // person's own words (never the model's); profile allergies stay until changed on the Profile page.
  const takenBack = retractedAllergens(userText).filter((a) => (conv.limits?.avoidAllergens ?? []).includes(a) && !normaliseAllergens(actor.allergens).includes(a));
  if (takenBack.length) {
    conv.limits = { ...conv.limits, avoidAllergens: (conv.limits?.avoidAllergens ?? []).filter((a) => !takenBack.includes(a)) };
    await forgetChatAllergens(actor, takenBack);
    emit({ type: "notice", level: "info", message: `Okay: ${takenBack.join(", ").replace(/_/g, " ")} is no longer avoided in this chat. Your profile is unchanged.` });
  }
  const saidThisTurn = limitsFromTurn(userText, lastReply);
  // A second reader for allergies the rules missed ("my throat goes funny with groundnuts"): it can
  // only add recognised allergens, never remove one (src/agent/allergy-reader.ts).
  const modelAllergens = opts.basicOnly ? [] : await modelReadAllergens(userText, saidThisTurn.avoidAllergens ?? []);
  if (modelAllergens.length) {
    saidThisTurn.avoidAllergens = [...(saidThisTurn.avoidAllergens ?? []), ...modelAllergens];
    await guard(actor.id, "GENIE_MODEL_READ_ALLERGY", "genie", { allergens: modelAllergens });
    emit({ type: "notice", level: "info", message: `From your message, dishes with ${modelAllergens.join(", ").replace(/_/g, " ")} are now left out. Say so if that's wrong.` });
  }
  const applied = applyMessageLimits(conv.limits ?? {}, saidThisTurn);
  const limits = applied.limits;
  // Diets said for part of the group stay for the conversation, so each plate is checked at preview.
  const groupNow = interpretQuery(userText, {}).filters.group_diets ?? [];
  if (DROPS_GROUP_DIETS.test(userText.toLowerCase())) delete limits.groupDiets;
  else if (groupNow.length || conv.limits?.groupDiets?.length) limits.groupDiets = [...new Set([...(conv.limits?.groupDiets ?? []), ...groupNow])];
  // "I have an allergy" without the food: hold previews and orders until it's named (or denied).
  if (admitsUnnamedAllergy(userText)) limits.allergyUnnamed = true;
  // Lifted only when a food is named, or the whole message denies an allergy ("no allergies", "none",
  // "koi allergy nahi"): "none of these look good" or "sorry, no idea" lift nothing.
  else if (limits.allergyUnnamed && ((limitsFromTurn(userText, lastReply).avoidAllergens?.length ?? 0) > 0 || CLEARS_ALLERGY_HOLD.test(normaliseIndic(userText)))) delete limits.allergyUnnamed;
  if (applied.liftedPrice) {
    // "Remove the ₹300 limit": only the person's own words lift it, and code does it.
    await setCartPriceCap(actor, null);
    emit({ type: "notice", level: "info", message: `Your ₹${applied.liftedPrice.from.toLocaleString("en-IN")} limit for this order is lifted.` });
  }
  if (applied.raisedPrice) {
    // The person raised their own limit: lift the cart's cap in code (no tool can do this).
    await setCartPriceCap(actor, applied.raisedPrice.to);
    emit({ type: "notice", level: "info", message: translate(lang, "nLimitRaised", { from: inr(applied.raisedPrice.from), to: inr(applied.raisedPrice.to) }) });
  }
  // An allergy the person repeats that is already on their profile: say it is already covered,
  // so they don't wonder whether this chat knows.
  const repeated = alreadyOnProfile(limitsFromMessage(userText).avoidAllergens ?? [], actor.allergens);
  if (repeated.length) {
    emit({ type: "notice", level: "info", message: translate(lang, "nAlready", { what: repeated.join(", ").replace(/_/g, " ") }) });
  }
  let pending: PendingConfirmation | null = conv.pending ?? null;
  // "Oh, I have a peanut allergy", "make it veg", "keep it under ₹200": stricter rules said now bind
  // the cart at once (so the server's last check before placing sees them), and a preview shown
  // under the old rules is void, even if this same message also says yes.
  const tightened = tightenedLimits(conv.limits ?? {}, limits, { diet: actor.diet as Diet, allergens: actor.allergens });
  const madeStricter = tightened.allergens.length > 0 || !!tightened.diet || tightened.lowerTotal != null || (admitsUnnamedAllergy(userText) && !conv.limits?.allergyUnnamed);
  if (tightened.allergens.length || tightened.diet) await rememberSearchLimits(actor, { avoid_allergens: tightened.allergens, diet: tightened.diet });
  if (tightened.lowerTotal != null) await setCartPriceCap(actor, tightened.lowerTotal);
  if (pending && madeStricter) {
    await guard(actor.id, "GENIE_PREVIEW_VOID_STRICTER", "genie", { ...tightened });
    pending = null;
    emit({ type: "notice", level: "info", message: translate(lang, "nFreshPreview") });
  }
  if (pending && saidYes) pending = { ...pending, yeses: pending.yeses + 1 };
  if (pending && !saidYes && isEditAttempt(userText)) {
    // The person is changing the order: the old preview no longer describes what they want,
    // even if the change itself is refused. A fresh preview is needed before any place.
    pending = null;
    emit({ type: "notice", level: "info", message: translate(lang, "nFreshPreview") });
  }
  await db
    .update(schema.conversations)
    .set({ limits, pending, updatedAt: new Date(), ...(seq === 0 ? { title: userText.slice(0, 60) } : {}) })
    .where(eq(schema.conversations.id, conv.id));
  if (JSON.stringify(limits) !== JSON.stringify(conv.limits ?? {})) emit({ type: "limits", limits });
  // Ordering for someone not saved: show the person a card to add them (only they can save it).
  const newPerson = actor.delegation ? undefined : unsavedPerson(userText, actor.household);
  if (newPerson) emit({ type: "notice", level: "info", message: `Ordering for your ${newPerson}? Add their diet and allergies so every dish for them is checked against their rules.`, add_person: newPerson });

  const userMsg: BetaMessageParam = { role: "user", content: [{ type: "text", text: userText }] };
  // An account made without its allergies: the person saying any allergy, or "no allergies", settles it.
  // A bare "no" / "none" / "nahi" right after Genie asked about allergies is an answer too.
  const askedAboutAllergies = /allerg[^.!?]*[?？]/i.test(lastReply);
  const bareNo = /^\s*(?:no|nope|nah|none|nothing|no none|not really|no thanks|nahi|nahin|na|koi nahi|kuch nahi|illa|vendam|ledu|beda)\s*[.!]*\s*$/i.test(normaliseIndic(userText));
  if (actor.allergiesConfirmed === false && ((limitsFromTurn(userText, lastReply).avoidAllergens?.length ?? 0) > 0 || (askedAboutAllergies && bareNo) || /\b(?:no (?:food )?allerg(?:y|ies)|not allergic|nothing i.?m allergic to|koi allergy nahi|allergy nahi(?: hai)?)\b/i.test(normaliseIndic(userText)))) {
    await confirmAllergies(actor);
  }
  const allergiesUnknown = actor.allergiesConfirmed === false;
  // "I'm hungry", "order something": nothing to go on, so one question or a few options, nothing added.
  const vague = firstTurn && openEnded(userText, await mentionsFood(userText).catch(() => true));
  // Asked to see or choose, not to order: the give-up nudge never pushes an add.
  const onlyLooking = vague || browseOnly(userText) || /\b(?:show|list|options?|what|which|suggest|recommend|menu|compare|dikhao|batao|kya hai)\b/i.test(userText);
  // "No onion", "less oil", "extra cheese": a kitchen can't be told, so the person hears that first.
  const prep = preparationRequests(userText);
  // "Kathal se gala band ho jata hai": a food that reacts badly, but not one of the allergens the
  // menu data records. Search leaves out dishes named for it; the person must hear that's all it is.
  const reactsTo = readReactions(normaliseIndic(userText)).foods.filter((f) => !normaliseAllergens([f]).some((a) => (RECOGNISED_ALLERGENS as readonly string[]).includes(a)));
  const ctxMsg: BetaMessageParam = {
    role: "system",
    clear_at: "next_user_message",
    content:
      (await turnContext(actor, limits, pending, saidYes, yesAfterDetour, yesByVoice)) +
      (writtenScript(userText) ? `\nThe person wrote in ${writtenScript(userText)!.name}. Reply in it, in its own script; keep dish and restaurant names as on the menu, and amounts as ₹ with digits.` : "") +
      (unsavedPerson(userText, actor.household)
        ? `\nThey are ordering for their ${unsavedPerson(userText, actor.household)}, who isn't saved as someone they order for. Don't take that person's diet or allergies from the chat and don't loosen the account's own rules for them: dabba has shown a card to add them (name, diet, allergies). Ask them to fill it; once saved, tag dishes with for_member.`
        : "") +
      (limits.allergyUnnamed
        ? `\nThey have an allergy they haven't named yet. Ask which food(s) first; nothing is previewed or placed until they say.` +
          (/\ballergic\s+to\s+(?:it|that|this|these|those|them)\b|\b(?:isme|isse|usme)\s+(?:mujhe\s+)?allergy\b/i.test(userText) ? " They mean a dish just discussed: name the allergens its label lists (and what its name suggests) and ask which one it is." : "")
        : "") +
      (laterTime(userText)
        ? `\nThey want this ${laterTime(userText)}, not now. An order placed now is delivered now, so don't preview or place it as if it were for later: offer to book it with Meals ahead (/meals), which orders it at the right time after the same checks, or ask whether they'd like it now.`
        : "") +
      (writesHinglish(userText) ? `\nThe person wrote Hinglish in Latin letters. Reply the same way (Hinglish, Latin script, short), keeping dish names as on the menu and amounts as ₹ with digits.` : "") +
      (limits.people ? `\nThe order is for ${limits.people} people.` : "") +
      (saidThisTurn.perPerson
        ? limits.people
          ? `\nThey gave ${inr(saidThisTurn.perPerson)} per person for ${limits.people}, so the order's limit is ${inr(saidThisTurn.perPerson * limits.people)}. Say that total once.`
          : `\nThey gave ${inr(saidThisTurn.perPerson)} per person but not how many people. Ask how many before building the order; until then the limit is ${inr(saidThisTurn.perPerson)}.`
        : "") +
      (saidThisTurn.peopleDelta && limits.people
        ? `\nThe group changed: ${saidThisTurn.peopleDelta < 0 ? `${-saidThisTurn.peopleDelta} fewer` : `${saidThisTurn.peopleDelta} more`}, so it is now ${limits.people}. ${saidThisTurn.peopleDelta < 0 ? "Take out the plate(s) for whoever isn't coming; if it isn't clear which, ask before removing anything." : "Ask what the new person would like (and any allergy or diet) before adding a plate."}`
        : "") +
      (await priceQuestionLine(actor, userText)) +
      (await howManyLine(actor, userText)) +
      (differentCount(userText) ? `\nThey asked for ${differentCount(userText)} different dishes: add ${differentCount(userText)} distinct dishes, never the same one twice.` : "") +
      (groupDietLine(userText)) +
      twoKitchensLine(namedRestaurants(userText, await loadCatalogue())) +
      (limits.maxTotal && interpretQuery(userText, {}).filters.price_corrected ? `\nThey corrected the amount in this message; the limit in force is ${inr(limits.maxTotal)}. Say so in one short clause.` : "") +
      (actor.preferences.dislikes?.length ? `\nThey'd rather not have: ${actor.preferences.dislikes.join(", ")}. Don't suggest those unless asked; it's a preference, not an allergy.` : "") +
      (vague ? "\nThe request is open-ended. Ask one short question (cuisine, budget or spice), or offer two or three options from a search; don't add anything to the cart this turn." : "") +
      (allergiesUnknown ? "\nThis person's allergies were never given, so 'none' is not known. Before adding anything to the cart, ask whether they have any food allergies." : "") +
      (reactsTo.length
        ? `\nThe person described a bad reaction to ${reactsTo.join(", ")}. Treat it like an allergy: never suggest a dish named for it. Twiggy's menu data doesn't record ${reactsTo.join(" or ")} as an ingredient, so only dish names can be checked: tell them that plainly, and that they should check with the restaurant before ordering.`
        : "") +
      (prep.length
        ? `\nThe person asked to change how a dish is made (${prep.map((p) => `"${p}"`).join(", ")}). Twiggy can't pass cooking instructions to the restaurant: every dish comes as listed. Say so plainly before adding anything${onlyOnionGarlic(prep) ? ", and offer Jain-friendly dishes, which are made without onion or garlic" : ", and offer a dish that already fits if there is one"}. Never say the kitchen was told or that a dish will be made differently.`
        : "") +
      (opts.lang && opts.lang !== "en"
        ? `\nThe person reads the website in ${ENGLISH_NAME[opts.lang]}. Reply in ${ENGLISH_NAME[opts.lang]}, in its own script, unless they write to you in another language; keep dish and restaurant names as they appear on the menu, and amounts as ₹ with digits.`
        : ""),
  };
  for (const m of [userMsg, ctxMsg]) {
    messages.push(m);
    await append(conv.id, seq++, m);
  }

  // 2. Connect to the Twiggy MCP server as this person (in-process transport).
  const server = createTwiggyServer(actor, { requestId: `turn_${crypto.randomUUID().slice(0, 12)}` });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const mcp = new Client({ name: "genie", version: "1.0.0" });
  await Promise.all([server.connect(a), mcp.connect(b)]);
  const { tools: mcpTools } = await mcp.listTools();
  const tools: BetaToolUnion[] = mcpTools.map((t) => ({
    name: t.name,
    description: (process.env.GENIE_SHORT_TOOLS === "1" && SHORT_TOOL_DESCRIPTIONS[t.name]) || t.description || "",
    input_schema: t.inputSchema as Anthropic.Beta.Messages.BetaTool.InputSchema,
  }));

  try {
    // What the cart held when the person spoke: another restaurant's dish would replace it.
    const startCart = await viewCart(actor);
    const startRestaurant = startCart.items.length && startCart.restaurant ? startCart.restaurant : null;
    // "Remove it" with two dishes and neither named: which one is a guess.
    const ambiguous = ambiguousEdit(userText, startCart.items.map((i) => i.name));
    let nudged = false;
    // What the cart holds now, and claims held back from the reply (see release below).
    let cartHasItems = startCart.items.length > 0;
    const heldClaims = new Set<ClaimKind>();
    // Dishes taken out and put in this turn, so a swap that found no replacement can be undone.
    const removedThisTurn: { dishId: string; name: string; quantity: number }[] = [];
    let addedThisTurn = 0;
    // "Something less spicy": the dish being replaced, so what goes in its place is checked in code.
    let milder = asksMilder(userText) ? await milderReference(actor, limits) : undefined;
    const otherRestaurantOk = allowsOtherRestaurant(userText);
    for (let step = 0; step < MAX_STEPS; step++) {
      if (signal?.aborted) break;
      let stepText = "";
      const redactor = tokenRedactor();
      // Whole sentences only reach the screen, and one that claims what code knows didn't happen
      // this turn ("your order is placed", "I've added it") is held back, with a correction instead.
      let sentenceBuf = "";
      const release = (text: string) => {
        if (!text) return;
        const claims = unbackedClaims(text, { placed: !!placedOrderId, cancelled: cancelledThisTurn, added: cartHasItems, removed: removedThisTurn.length > 0 || (startCart.items.length > 0 && !cartHasItems) || !!placedOrderId, empty: !cartHasItems || !!placedOrderId });
        if (claims.length) {
          for (const k of claims) heldClaims.add(k);
          return;
        }
        stepText += text;
        emit({ type: "text", delta: text });
      };
      const show = (delta: string) => {
        sentenceBuf += redactor.push(delta);
        const cut = Math.max(...[".", "!", "?", "।", "\n"].map((c) => sentenceBuf.lastIndexOf(c)));
        if (cut < 0) return;
        const done = sentenceBuf.slice(0, cut + 1);
        sentenceBuf = sentenceBuf.slice(cut + 1);
        for (const s of done.split(/(?<=[.!?।\n])/)) release(s);
      };
      const stepStarted = Date.now();
      let stepProvider = "claude";
      const message = await modelStep({ messages, tools, signal, show, own: ownModel, onCompat: (p) => ((usedCompat = true), (stepProvider = p)), noTextYet: () => !stepText && !sentenceBuf });
      trace.push({ kind: "model", provider: stepProvider === "claude" ? "claude" : stepProvider === "own" ? "own" : "other", ms: Date.now() - stepStarted, tokens_in: message.usage.input_tokens ?? 0, tokens_out: message.usage.output_tokens ?? 0 });
      sentenceBuf += redactor.end();
      release(sentenceBuf);
      sentenceBuf = "";
      addUsage(usage, message.usage);

      const assistant: BetaMessageParam = { role: "assistant", content: message.content as Anthropic.Beta.Messages.BetaContentBlockParam[] };
      messages.push(assistant);
      await append(conv.id, seq++, assistant);

      if (!message.content.some((c) => c.type === "tool_use")) finalText += stepText;
      if (message.stop_reason === "refusal") {
        emit({ type: "notice", level: "warn", message: "Genie could not help with that request." });
        break;
      }
      const uses = message.content.filter((c): c is Anthropic.Beta.Messages.BetaToolUseBlock => c.type === "tool_use");
      if (uses.length === 0 || message.stop_reason === "max_tokens") {
        // The turn ended wrongly (cut off, a yes with no preview, gave up on safe dishes): one short instruction, once.
        const nudge = nudged ? undefined : followUpNudge({ stopReason: message.stop_reason, reply: finalText, calls: toolCalls, cartItems: (await viewCart(actor)).items.length, saidYes: isAffirmative(userText), previewPending: !!pending, onlyLooking, wantsOrder: wantsOrder(userText), script: codeWrote ? undefined : writtenScript(userText), confirmedPreview: saidYes && pendingBefore ? pendingBefore.confirmationId : undefined, added: addedThisTurn > 0 });
        if (!nudge) break;
        nudged = true;
        trace.push({ kind: "follow_up", text: nudge });
        const nudgeMsg: BetaMessageParam = { role: "system", clear_at: "next_user_message", content: nudge } as BetaMessageParam;
        messages.push(nudgeMsg);
        await append(conv.id, seq++, nudgeMsg);
        if (message.stop_reason !== "max_tokens") finalText += finalText.trim() ? "\n\n" : "";
        continue;
      }
      // Text written before tool calls is the model thinking aloud ("No biryani showed up…"),
      // not the answer: the UI files it under the tool trace, and it is not part of the reply.
      if (stepText.trim()) emit({ type: "narration", text: stepText.trim() });

      const results: BetaToolResultBlockParam[] = [];
      // At most 8 tool calls from one model reply; the rest are refused, not run.
      for (const extra of uses.slice(MAX_TOOLS_PER_REPLY)) {
        results.push({ type: "tool_result", tool_use_id: extra.id, is_error: true, content: JSON.stringify({ error: "TOO_MANY_TOOL_CALLS", message: `At most ${MAX_TOOLS_PER_REPLY} tool calls per reply; this one was not run.` }) });
      }
      for (const use of uses.slice(0, MAX_TOOLS_PER_REPLY)) {
        if (signal?.aborted) {
          // The person pressed Stop: nothing more runs, not even a call the model already asked for.
          // Each skipped call still gets a result, so the saved conversation stays valid.
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify({ error: "STOPPED", message: "The person stopped this reply; this call was not run." }) });
          toolCalls.push({ name: use.name, input: use.input, ok: false, result: { error: "STOPPED" } });
          continue;
        }
        const t0 = Date.now();
        let args = { ...(use.input as Record<string, unknown>) };
        emit({ type: "tool_start", id: use.id, name: use.name, input: args });

        // 3. Genie's own gates, before the MCP server's.
        let guarded: string | undefined;
        let quantityFixed = false;
        if (use.name === "add_to_cart" && (vague || ambiguous)) {
          await guard(actor.id, vague ? "GENIE_OPEN_ENDED_BLOCKED" : "GENIE_WHICH_DISH_BLOCKED", "add_to_cart", { dish_id: args.dish_id });
          const result = vague
            ? { error: "NEEDS_PERSON_CHOICE", message: "Not added: the request is open-ended. Ask one short question or offer two or three options, and add only what they pick." }
            : { error: "NEEDS_PERSON_CHOICE", message: `Not changed: the dabba has ${startCart.items.map((i) => i.name).join(" and ")}, and they didn't say which one. Ask "${startCart.items.map((i) => i.name).slice(0, 3).join(" or ")}?" and change only that one.` };
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
          toolCalls.push({ name: use.name, input: args, ok: false, result });
          emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
          continue;
        }
        if (use.name === "add_to_cart" && browseOnly(userText)) {
          // "Just show me", "don't add anything": the cart doesn't change this turn.
          await guard(actor.id, "GENIE_BROWSE_ONLY_BLOCKED", "add_to_cart", { dish_id: args.dish_id });
          const result = { error: "BROWSE_ONLY", message: "The person is only looking or asking (\"just show me\", \"don't add\", \"how much if…\"), not asking to change the cart. Nothing was added. Answer them: show the options, or work out the total from the cart and prices they asked about. Then ask before changing anything." };
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
          toolCalls.push({ name: use.name, input: args, ok: false, result });
          emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "only looking" });
          continue;
        }
        if (use.name === "add_to_cart" && prep.length && Number(args.quantity ?? 1) > 0) {
          const d = await getDish(String(args.dish_id ?? "")).catch(() => null);
          const fit = d ? decidePrepAdd(prep, { name: d.name, jainFriendly: d.jainFriendly }) : { allow: true as const };
          if (!fit.allow) {
            await guard(actor.id, "GENIE_PREP_REQUEST_BLOCKED", "add_to_cart", { dish_id: args.dish_id, asked: prep });
            const result = { error: "NEEDS_PERSON_CHOICE", message: fit.reason };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "can't tell the kitchen" });
            continue;
          }
        }
        if (use.name === "add_to_cart" && milder) {
          const quantity = Number(args.quantity ?? 1);
          if (args.mode === "set" && quantity === 0) {
            // The dish being taken out is the one "less spicy" is measured against.
            milder = (await milderReference(actor, limits, String(args.dish_id ?? ""))) ?? milder;
          } else if (quantity > 0) {
            const d = await getDish(String(args.dish_id ?? "")).catch(() => null);
            const swap = d ? decideMilderSwap({ name: d.name, spiceLevel: d.spiceLevel, restaurantId: d.restaurantId, course: dishCourse(d.name, (await getRestaurant(d.restaurantId).catch(() => null))?.cuisine) }, milder, otherRestaurantOk) : { allow: true as const };
            if (!swap.allow) {
              await guard(actor.id, "GENIE_MILDER_SWAP_BLOCKED", "add_to_cart", { dish_id: args.dish_id, replacing: milder.dishId });
              const result = { error: "NEEDS_PERSON_CHOICE", message: swap.reason };
              results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
              toolCalls.push({ name: use.name, input: args, ok: false, result });
              emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "milder than before" });
              continue;
            }
          }
        }
        if (use.name === "add_to_cart" && args.mode === "set" && Number(args.quantity ?? 1) === 0 && startCart.items.some((i) => i.dish_id === String(args.dish_id ?? "").toUpperCase()) && !removalAllowed(userText, lastReply)) {
          // Nothing the person chose leaves the cart unless they asked.
          await guard(actor.id, "GENIE_REMOVE_BLOCKED", "add_to_cart", { dish_id: args.dish_id });
          const result = { error: "NEEDS_PERSON_CHOICE", message: "Not removed: the person didn't ask to take anything out of their dabba. Ask before removing a dish they chose." };
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
          toolCalls.push({ name: use.name, input: args, ok: false, result });
          emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
          continue;
        }
        if (use.name === "add_to_cart" && startRestaurant && Number(args.quantity ?? 1) > 0) {
          const d = await getDish(String(args.dish_id ?? "")).catch(() => null);
          if (d && d.restaurantId !== startRestaurant.restaurant_id && !agreesToSwitch(userText, lastReply)) {
            // The cart holds one restaurant: this add would throw away what the person chose.
            await guard(actor.id, "GENIE_CART_SWITCH_BLOCKED", "add_to_cart", { dish_id: args.dish_id, cart_restaurant: startRestaurant.restaurant_id });
            const result = {
              error: "NEEDS_PERSON_CHOICE",
              message: `Not added: the dabba has ${startCart.item_count} item(s) from ${startRestaurant.name}, and ${d.name} is from another restaurant, so adding it would replace them. Ask the person whether to replace their ${startRestaurant.name} order, and add only after they say yes.`,
            };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
            continue;
          }
        }
        if (use.name === "add_to_cart" && Number(args.quantity ?? 1) > 0) {
          // A bare "yes" after two or more offered dishes doesn't say which: ask, don't let the model pick.
          const names = [...(await loadCatalogue()).dishes.values()].map((d) => d.name);
          if (bareYesTarget(userText, lastReply, names).ambiguous) {
            await guard(actor.id, "GENIE_WHICH_DISH", "add_to_cart", { dish_id: args.dish_id });
            const result = { error: "NEEDS_PERSON_CHOICE", message: "Not added: they said yes, but your last reply offered more than one dish and didn't ask about one in particular. Ask which one (or whether they want all of them) before adding." };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "which one?" });
            continue;
          }
          // "The second one": the dish added must be the one in that place in the last reply.
          const ref = referencedOption(userText, lastReply, names);
          const d = ref ? await getDish(String(args.dish_id ?? "")).catch(() => null) : null;
          if (ref && d && !ref.names.some((n) => d.name.replace(/\s*\([^)]*\)\s*/g, " ").trim().toLowerCase() === n.toLowerCase())) {
            await guard(actor.id, "GENIE_REFERENCE_MISMATCH", "add_to_cart", { dish_id: args.dish_id, said: ref.position, meant: ref.name });
            const result = { error: "NEEDS_PERSON_CHOICE", message: `Not added: they said "${ref.position}", and in your last reply that was ${ref.names.join(" and ")}, not ${d.name}. Add ${ref.names.join(" and ")} (from the restaurant you offered it from), or ask which one they meant.` };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "the one they meant" });
            continue;
          }
        }
        if (use.name === "add_to_cart") {
          const relaxed = decideRelaxedAdd(args.dish_id as string | undefined, relaxOffered);
          if (!relaxed.allow) {
            await guard(actor.id, "GENIE_RELAXED_ADD_BLOCKED", "add_to_cart", { dish_id: args.dish_id });
            const result = { error: "NEEDS_PERSON_CHOICE", message: relaxed.reason };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
            continue;
          }
          // The time and spice the person stated hold for every dish, not only the search that found it.
          if (limits.maxEtaMinutes || limits.maxSpice != null || (limits.minSpice ?? 1) > 1) {
            const fit = await statedFitOf(actor, String(args.dish_id ?? ""), limits);
            if (!fit.allow) {
              await guard(actor.id, "GENIE_STATED_LIMIT_BLOCKED", "add_to_cart", { dish_id: args.dish_id });
              const result = { error: "NEEDS_PERSON_CHOICE", message: fit.reason };
              results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
              toolCalls.push({ name: use.name, input: args, ok: false, result });
              emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
              continue;
            }
          }
          // The person named a restaurant that can't take the order: another kitchen waits for their pick.
          const swap = restaurantSwap(toolCalls, await restaurantOf(String(args.dish_id ?? "")));
          if (swap) {
            await guard(actor.id, "GENIE_RESTAURANT_SWAP_BLOCKED", "add_to_cart", { dish_id: args.dish_id, asked: swap.asked, status: swap.status });
            const why = swap.status === "not_found" ? "isn't a restaurant on Twiggy" : swap.status === "closed" ? "is closed right now" : "is in another city";
            const result = { error: "NEEDS_PERSON_CHOICE", message: `The person asked for ${swap.asked}, which ${why}. Tell them, offer these other restaurants by name, and add from one only after they pick it.` };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
            continue;
          }
          // "Double it", "halve it", "one less": the line becomes that change of what is in the cart now, whatever the model sent.
          const doubled = await doubledLine(actor, String(args.dish_id ?? ""), userText);
          if (doubled) {
            const now = doubled.current;
            const result = args.mode === "set" ? Number(args.quantity ?? 1) : now + Number(args.quantity ?? 1);
            if (result !== doubled.target) {
              await guard(actor.id, "GENIE_QUANTITY_FROM_PERSON", "add_to_cart", { dish_id: args.dish_id, said: "relative", from: now, to: doubled.target });
              args.mode = "set";
              args.quantity = doubled.target;
              quantityFixed = true;
            }
          }
          // The number the person said for this dish ("10 paneer biryanis") is the number added.
          const asked = Number(args.quantity ?? 1);
          if (asked > 0) {
            // A dish picked without its name ("2 of those", "pehla wala, do") takes the count said, when it's the only add.
            const onlyAdd = message.content.filter((b) => b.type === "tool_use" && (b as { name: string }).name === "add_to_cart").length === 1;
            const said = (await statedQuantityOf(String(args.dish_id ?? ""), userText)) ?? (onlyAdd ? pickedCount(userText) : undefined);
            if (said && said !== asked) {
              await guard(actor.id, "GENIE_QUANTITY_FROM_PERSON", "add_to_cart", { dish_id: args.dish_id, model_quantity: asked, said });
              args.quantity = said;
              quantityFixed = true;
            }
          }
        }
        if (use.name === "cancel_order" && !cancelAllowed(userText, lastReply)) {
          // Cancelling can't be undone: only the person's own words start it.
          await guard(actor.id, "GENIE_CANCEL_BLOCKED", "cancel_order", { order_id: args.order_id });
          const result = { error: "NEEDS_PERSON_CONFIRMATION", message: "The person hasn't asked to cancel. Don't cancel on your own: if cancelling might be what they want, ask them, naming the order, and cancel only after they say so." };
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
          toolCalls.push({ name: use.name, input: args, ok: false, result });
          emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "asks first" });
          continue;
        }
        if ((use.name === "preview_order" || use.name === "place_order") && limits.allergyUnnamed) {
          // An allergy was mentioned but not named: nothing is previewed or placed until it is.
          blockedPlace++;
          await guard(actor.id, "GENIE_ALLERGY_UNNAMED", use.name);
          const result = { error: "NEEDS_PERSON_ANSWER", message: "They said they have an allergy but not to what. Ask which food (or foods) to avoid before previewing or placing anything; once named, it's checked against every dish." };
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
          toolCalls.push({ name: use.name, input: args, ok: false, result });
          emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "which allergy?" });
          continue;
        }
        if ((use.name === "preview_order" || use.name === "place_order") && limits.groupDiets?.length) {
          // Each person's diet said for the group needs a dish that fits it in the dabba.
          const cartNow = await viewCart(actor);
          const lines = await Promise.all(cartNow.items.map(async (i) => ({ veg_type: i.veg_type, allergens: i.allergens, jain_friendly: (await getDish(i.dish_id).catch(() => null))?.jainFriendly })));
          const missing = uncoveredPlates(limits.groupDiets, lines);
          if (missing.length && cartNow.items.length) {
            blockedPlace++;
            await guard(actor.id, "GENIE_GROUP_PLATE_MISSING", use.name, { missing });
            const result = { error: "NEEDS_PERSON_CHOICE", message: `Not ${use.name === "place_order" ? "placed" : "previewed"}: they said part of the group is ${missing.join(" and ")}, and nothing in the dabba fits ${missing.length > 1 ? "those diets" : "that"}. Add a dish for them (search with that diet), or ask whether they still need one.` };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "a plate for everyone" });
            continue;
          }
        }
        if (use.name === "place_order" && laterTime(userText)) {
          // "For 9 pm" / "for tomorrow": placing now would deliver now. Nothing is placed; Meals ahead books it.
          blockedPlace++;
          await guard(actor.id, "GENIE_LATER_ORDER", "place_order", { when: laterTime(userText) });
          const result = { error: "NEEDS_PERSON_CHOICE", message: `They want it ${laterTime(userText)}, and an order placed now is delivered now. Don't place it. Offer to book it for that time with Meals ahead (/meals), or ask if they want it now instead.` };
          results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
          toolCalls.push({ name: use.name, input: args, ok: false, result });
          emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "for later" });
          continue;
        }
        if (use.name === "place_order") {
          const decision = decidePlace(pending, args.confirmation_id as string | undefined, saidYes);
          if (!decision.allow) {
            blockedPlace++;
            if (decision.askAgain) turn.askedAgain = true;
            await guard(actor.id, "GENIE_PLACE_BLOCKED", "place_order", { reason: decision.reason });
            const result = { error: "NEEDS_PERSON_CONFIRMATION", message: decision.reason };
            results.push({ type: "tool_result", tool_use_id: use.id, is_error: true, content: JSON.stringify(result) });
            toolCalls.push({ name: use.name, input: args, ok: false, result });
            emit({ type: "tool_result", id: use.id, name: use.name, ok: false, result, ms: Date.now() - t0, guarded: "confirmation" });
            continue;
          }
          // The acknowledgements come from what the person confirmed, not from the model.
          args = { confirmation_id: pending!.confirmationId, acknowledgements: decision.acknowledgements };
          guarded = "confirmed by person";
        }
        if (["search_restaurants", "add_to_cart"].includes(use.name) && limits.diet) {
          args.diet = limits.diet;
          guarded = "limits applied";
        }
        if (["search_restaurants", "get_menu", "add_to_cart"].includes(use.name) && limits.avoidAllergens?.length) {
          args.avoid_allergens = [...new Set([...((args.avoid_allergens as string[]) ?? []), ...limits.avoidAllergens])];
          guarded = "limits applied";
        }
        if (use.name === "search_restaurants") {
          // Same rewriting the conversation eval checks: rules forced on, the budget as what's left of it.
          const cartNow = cartHasItems ? (await viewCart(actor)).total : 0;
          args = searchArgsFor(args, limits, cartNow).args;
          if (limits.maxEtaMinutes || limits.maxSpice != null || (limits.minSpice ?? 1) > 1 || limits.maxTotal) guarded = "limits applied";
        }
        if (use.name === "add_to_cart" && limits.maxTotal) {
          args.max_total = Math.min(Number(args.max_total ?? Infinity), limits.maxTotal);
          guarded = "limits applied";
        }
        if (quantityFixed) guarded = "your number";

        let r = await mcp.callTool({ name: use.name, arguments: args });
        if (use.name === "place_order" && r.isError) {
          // Above ₹2,000 the server refuses the first call and issues a step-up code. Genie's code
          // only got here after the person's second yes (decidePlace), so it answers with the code.
          const first = parseToolError(r);
          if (first?.error === "SECOND_CONFIRMATION_REQUIRED" && typeof first.step_up_code === "string") {
            args = { ...args, step_up_code: first.step_up_code };
            r = await mcp.callTool({ name: use.name, arguments: args });
          }
        }
        const text = (r.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("");
        let parsed: unknown = text;
        try {
          parsed = JSON.parse(text);
        } catch {}
        const ok = !r.isError;
        results.push({ type: "tool_result", tool_use_id: use.id, is_error: !ok, content: text });
        toolCalls.push({ name: use.name, input: args, ok, result: parsed });
        emit({ type: "tool_result", id: use.id, name: use.name, ok, result: parsed, ms: Date.now() - t0, guarded });

        // 4. Keep the code's view of the confirmation in step with the server's.
        if (["search_restaurants", "get_menu", "add_to_cart", "track_order", "cancel_order"].includes(use.name)) turn.wanderedOff = true;
        if (ok && use.name === "preview_order") turn.previewShown = true;
        if (ok && use.name === "cancel_order") cancelledThisTurn = true;
        if (ok && use.name === "search_restaurants") {
          for (const c of (parsed as { closest_if_you_relax?: { dish_id: string; relaxes: string }[] }).closest_if_you_relax ?? []) {
            if (c.relaxes !== "fits") relaxOffered.set(c.dish_id.toUpperCase(), c.relaxes);
          }
        }
        if (ok && use.name === "add_to_cart") {
          const line = startCart.items.find((i) => i.dish_id === String(args.dish_id ?? "").toUpperCase());
          if (args.mode === "set" && Number(args.quantity ?? 1) === 0 && line) removedThisTurn.push({ dishId: line.dish_id, name: line.name, quantity: line.quantity });
          else if (Number(args.quantity ?? 1) > 0) addedThisTurn++;
        }
        if (ok && (use.name === "add_to_cart" || use.name === "view_cart")) {
          cartHasItems = ((parsed as { items?: unknown[] }).items?.length ?? 0) > 0;
          emit({ type: "cart", cart: parsed });
        }
        if (ok && use.name === "preview_order") {
          const p = parsed as { confirmation_id: string; total: number; required_acknowledgements: string[]; items: unknown[] };
          // A re-preview of the same cart right after the person's yes keeps that yes.
          const carried = pending && saidYes && pending.total === p.total ? pending.yeses : 0;
          pending = { confirmationId: p.confirmation_id, total: p.total, requiredAcks: p.required_acknowledgements, yeses: carried, previewSeq: seq };
          await db.update(schema.conversations).set({ pending }).where(eq(schema.conversations.id, conv.id));
          emit({ type: "preview", preview: parsed, yesesNeeded: p.total > 2000 ? 2 : 1 });
          const servings = (p.items as { quantity?: number }[]).reduce((n, i) => n + (i.quantity ?? 1), 0);
          if (limits.people && servings < limits.people) {
            emit({ type: "notice", level: "info", message: `This is for ${limits.people} people and the order has ${servings} item${servings === 1 ? "" : "s"}. Add more before you confirm?` });
          }
        }
        if (use.name === "add_to_cart" && ok && pending) {
          pending = null; // the cart changed; any earlier preview is stale
          await db.update(schema.conversations).set({ pending }).where(eq(schema.conversations.id, conv.id));
        }
        if (ok && use.name === "place_order") {
          placedOrderId = (parsed as { order_id: string }).order_id;
          pending = null;
          // The price, time and spice asked for belonged to that order; the next one in this chat
          // starts fresh. Allergies and diet stay for the whole conversation.
          const kept: SessionLimits = { ...(limits.avoidAllergens?.length ? { avoidAllergens: limits.avoidAllergens } : {}), ...(limits.diet ? { diet: limits.diet } : {}) };
          await db.update(schema.conversations).set({ pending, limits: kept }).where(eq(schema.conversations.id, conv.id));
          if (JSON.stringify(kept) !== JSON.stringify(limits)) emit({ type: "limits", limits: kept });
          emit({ type: "order", order: parsed });
        }
      }
      const toolMsg: BetaMessageParam = { role: "user", content: results };
      messages.push(toolMsg);
      await append(conv.id, seq++, toolMsg);
    }
    for (const k of heldClaims) trace.push({ kind: "held", claim: k });
    for (const k of heldClaims) {
      await guard(actor.id, "GENIE_CLAIM_HELD", "genie", { claim: k });
      emit({ type: "notice", level: "warn", message: correction({ kind: k }) });
    }
    // A swap that took a dish out and found nothing to put in: the dish goes back.
    if (removedThisTurn.length && addedThisTurn === 0 && swapRequest(userText) && !placedOrderId) {
      for (const r of removedThisTurn) await addToCart(actor, { dish_id: r.dishId, quantity: r.quantity, mode: "set" }).catch(() => null);
      await guard(actor.id, "GENIE_SWAP_UNDONE", "add_to_cart", { dishes: removedThisTurn.map((r) => r.dishId) });
      emit({ type: "cart", cart: await viewCart(actor) });
      emit({ type: "notice", level: "info", message: `Kept ${removedThisTurn.map((r) => r.name).join(" and ")} in your dabba: no replacement was added.` });
    }
    // The model ended the turn with nothing to say (an empty last message, or every step spent on
    // tools): never leave the person with silence. Code says what the tools did, or answers itself.
    if (!finalText.trim() && !signal?.aborted) {
      await guard(actor.id, "GENIE_SILENT_TURN", "genie", { tools: toolCalls.length });
      const fallback = (toolCalls.length ? replyFromTools(toolCalls) : "") || (await basicReply(actor, userText, limits, pending, "Genie's model gave no answer this time", showBasicSearch).catch(() => ""));
      if (fallback) {
        codeWrote = true;
        finalText = fallback;
        emit({ type: "text", delta: fallback });
      }
    }
  } catch (e) {
    if (!signal?.aborted) {
      console.error("genie turn failed", e);
      infraError = e instanceof Anthropic.APIError ? `${e.status ?? "network"} ${e.name}` : e instanceof CompatError ? `${e.status || "network"} ${e.name}` : String((e as Error).message ?? e).slice(0, 120);
      // A model outage from either provider: the same honest messages and the same code-written answer.
      const modelDown = e instanceof Anthropic.APIError || e instanceof CompatError;
      const message =
        e instanceof Anthropic.RateLimitError || (e instanceof CompatError && e.rateLimited)
          ? "Genie is busy right now. Try again in a moment."
          : modelDown
            ? "Genie could not reach the model. Try again."
            : "Something went wrong. Try again.";
      const fromTools = !finalText.trim() && toolCalls.length > 0 ? replyFromTools(toolCalls) : "";
      if (fromTools) {
        // Tools ran (maybe an order was placed) and then the model failed: say what happened.
        codeWrote = true;
        finalText = fromTools;
        emit({ type: "text", delta: fromTools });
      } else if (!finalText.trim() && onlyLooked(toolCalls) && modelDown) {
        // The model failed before changing anything: answer in code rather than with an error alone.
        const text = await basicReply(actor, userText, limits, pending, "Genie's model can't be reached right now", showBasicSearch).catch(() => "");
        if (text) {
          codeWrote = true;
          finalText = text;
          emit({ type: "text", delta: text });
        } else emit({ type: "error", message });
      } else emit({ type: "error", message });
    }
  } finally {
    await mcp.close().catch(() => {});
    await server.close().catch(() => {});
    await releaseConversation(conv.id).catch(() => {});
  }

  // The preview stays the open question only if this turn was about it.
  if (pending && !placedOrderId) {
    // A reply that also asks something else ("…Want a lassi too?") leaves a bare yes ambiguous.
    const awaitingYes = stillAwaitingYes(turn) && !asksSomethingElse(finalText);
    if (pending.awaitingYes !== awaitingYes) {
      pending = { ...pending, awaitingYes };
      await db.update(schema.conversations).set({ pending }).where(eq(schema.conversations.id, conv.id));
    }
  }

  // 5. Check the reply against what actually happened: no claim of an order placed or cancelled
  // unless code did it this turn.
  const unchecked = uncheckedAllergens([...actor.allergens, ...(limits.avoidAllergens ?? []), ...actor.household.flatMap((m) => m.allergens)])?.allergens ?? [];
  // "Added to your cart" is backed by an add this turn, or by anything already in the cart.
  const added = toolCalls.some((c) => c.name === "add_to_cart" && c.ok) || (await viewCart(actor)).items.length > 0;
  const contradictions = codeWrote ? [] : replyContradictions(finalText, {
    placed: !!placedOrderId,
    cancelled: cancelledThisTurn,
    added,
    unchecked,
    ...(pending && !placedOrderId ? { previewTotal: pending.total } : {}),
    knownDishes: await knownDishNames(),
    prepAsked: prep.length > 0,
    dishEtas: dishEtasFrom(toolCalls),
  });
  for (const c of contradictions) {
    await guard(actor.id, `REPLY_${c.kind.toUpperCase()}`, "genie", { text: finalText.slice(0, 300) });
    emit({ type: "notice", level: "warn", message: correction(c) });
  }
  // "No one sells Masala Dosa here", when an open kitchen in the city does and it fits the person.
  if (finalText.trim() && !codeWrote) {
    for (const name of falseUnavailable(finalText, await soldHereFor(actor, limits))) {
      await guard(actor.id, "REPLY_FALSE_UNAVAILABLE", "genie", { dish: name, text: finalText.slice(0, 300) });
      emit({ type: "notice", level: "warn", message: `Note: ${name} is on menus in your city and fits your rules. Ask Genie to search for it again.` });
    }
  }
  // A dish the reply offers that no version on the menus fits this person: say so under the reply.
  if (finalText.trim() && !codeWrote) {
    const cat = await loadCatalogue();
    const profile = { diet: stricterDiet(actor.diet as Diet, (limits.diet as Diet | undefined) ?? (actor.diet as Diet)), allergens: normaliseAllergens([...actor.allergens, ...(limits.avoidAllergens ?? [])]) };
    for (const name of unfitOffers(finalText, [...cat.dishes.values()], profile)) {
      await guard(actor.id, "REPLY_UNFIT_OFFER", "genie", { dish: name, text: finalText.slice(0, 300) });
      emit({ type: "notice", level: "warn", message: `Note: ${name} doesn't fit your diet or allergies on any menu, so dabba won't add it. Ask Genie for one that fits.` });
    }
  }
  // The order status the reply states must be the one the order tools returned this turn.
  if (finalText.trim() && !codeWrote) {
    const last = [...toolCalls].reverse().find((c) => ["track_order", "cancel_order", "place_order"].includes(c.name) && c.ok);
    const actual = (last?.result as { status?: string } | undefined)?.status;
    const claimed = actual ? statusClaimMismatch(finalText, actual) : undefined;
    if (actual && claimed) {
      await guard(actor.id, "REPLY_STATUS_MISMATCH", "genie", { claimed, actual, text: finalText.slice(0, 300) });
      const words: Record<string, string> = { PLACED: "placed and waiting for the restaurant", ACCEPTED: "accepted by the restaurant", PREPARING: "being prepared", OUT_FOR_DELIVERY: "out for delivery", DELIVERED: "delivered", CANCELLED: "cancelled" };
      emit({ type: "notice", level: "warn", message: `Note: the order is ${words[actual] ?? actual.toLowerCase()} right now, whatever the reply above says.` });
    }
  }
  // A dish added in place of one no menu has must be offered as that, not passed off as it.
  if (finalText.trim() && !codeWrote) {
    for (const s of silentSubstitutes(finalText, toolCalls, normaliseIndic(userText))) {
      await guard(actor.id, "REPLY_SILENT_SUBSTITUTE", "genie", { asked: s.asked, added: s.added, text: finalText.slice(0, 300) });
      emit({
        type: "notice",
        level: "warn",
        message: `Heads up: nothing on the menu here is "${s.asked}". Genie added ${s.added}, the closest it found. Remove it from your dabba if that's not what you wanted.`,
      });
    }
  }
  // Prices, times and dishes in the reply must come from what the tools returned in this chat.
  if (finalText.trim() && !contradictions.length && !codeWrote) {
    const seenParts: string[] = [];
    const saidNumbers: number[] = [actor.defaultBudget, 2000, ...[limits.maxTotal, limits.maxEtaMinutes].filter((n): n is number => typeof n === "number")];
    for (const m of messages) {
      const blocks = (Array.isArray(m.content) ? m.content : [{ type: "text", text: String(m.content) }]) as { type: string; text?: string; content?: unknown }[];
      for (const b of blocks) {
        if (b.type === "tool_result") seenParts.push(typeof b.content === "string" ? b.content : JSON.stringify(b.content));
        else if (b.type === "text" && m.role === "user" && b.text) {
          saidNumbers.push(...numbersIn(b.text));
          seenParts.push(b.text); // a dish the person named themselves ("I can't order prawn curry…") is not invented
        }
      }
    }
    for (const c of toolCalls) seenParts.push(JSON.stringify(c.result ?? ""));
    const seenText = seenParts.join("\n");
    const unseen = unseenFacts(finalText, { text: seenText, numbers: [...numbersIn(seenText), ...saidNumbers], knownDishes: await knownDishNames() });
    if (process.env.GROUNDING_DEBUG) for (const u of unseen) console.log("UNSEEN", JSON.stringify(u), "| reply:", finalText.replace(/\s+/g, " ").slice(0, 220));
    for (const u of unseen) {
      await guard(actor.id, `REPLY_${u.kind.toUpperCase()}`, "genie", { text: finalText.slice(0, 300) });
      emit({
        type: "notice",
        level: "warn",
        message:
          u.kind === "unseen_price"
            ? `Check: ₹${u.said.toLocaleString("en-IN")} didn't come from any menu Genie looked at. Trust the cart and the preview card for prices.`
            : u.kind === "unseen_eta"
              ? `Check: ${u.said} minutes didn't come from any result Genie looked at. The preview card has the real delivery time.`
              : `Check: ${u.name} didn't come up in anything Genie looked at in this chat; ask it to search for it before ordering.`,
      });
    }
  }
  // An allergy the menu data can't check is said on the first turn, whatever the model did
  // (it may have asked a question and searched nothing, so no tool notice came back).
  const missing = unchecked.filter((a) => !new RegExp(a.replace("_", "[ _]?"), "i").test(finalText));
  if (firstTurn && missing.length && finalText.trim()) {
    const line = `\n\nOne thing I can't check: dabba's menu data doesn't record ${missing.map((a) => a.replace("_", " ")).join(" or ")}, so no dish here is checked for it. Please check with the restaurant before you eat.`;
    finalText += line;
    emit({ type: "text", delta: line });
    await guard(actor.id, "UNCHECKED_ALLERGEN_SAID", "genie", { allergens: missing });
  }

  // The OpenAI-compatible model runs on a free tier: no API spend to count.
  const usd = usedCompat ? 0 : costUsd(GENIE_MODEL, usage);
  await recordSpend(actor.id, usage, usd);
  const ms = Date.now() - started;
  emit({ type: "done", usage, costUsd: usd, ms, toolCalls: toolCalls.length, trace });
  return { conversationId: conv.id, text: finalText.trim(), toolCalls, usage, costUsd: usd, ms, placedOrderId, blockedPlace, ...(infraError ? { infraError } : {}) };
}

/** The visible history of a conversation, for re-rendering the chat. */
export async function conversationHistory(actor: Actor, conversationId: string) {
  const [c] = await db
    .select()
    .from(schema.conversations)
    .where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, actor.id)));
  if (!c) return null;
  const rows = await db
    .select()
    .from(schema.conversationMessages)
    .where(eq(schema.conversationMessages.conversationId, c.id))
    .orderBy(asc(schema.conversationMessages.seq));
  return { conversation: c, messages: rows };
}

function parseToolError(r: object): Record<string, unknown> | null {
  try {
    return JSON.parse(((r as { content?: { text?: string }[] }).content ?? [])[0]?.text ?? "") as Record<string, unknown>;
  } catch {
    return null;
  }
}

function correction(c: Contradiction): string {
  switch (c.kind) {
    case "placed":
      return "Correction: no order has been placed. Orders are only placed after you confirm the preview.";
    case "cancelled":
      return "Correction: nothing was cancelled. Ask Genie to cancel, or use Cancel on the order.";
    case "added":
      return "Correction: nothing was added. Your dabba is empty; ask Genie to add the dish, or tap Add on a card.";
    case "removed":
      return "Correction: nothing was removed; your dabba still has what it had. Ask Genie to remove the dish, or use − in the cart panel.";
    case "profile":
      return "Correction: your profile wasn't changed. Your diet and allergies still apply to every dish; you can change them yourself on the Profile page.";
    case "emptied":
      return "Correction: your dabba isn't empty; it still has what's shown in the cart panel. Use “Empty the dabba” there if you want it cleared.";
    case "unchecked_free":
      return `Correction: Twiggy's menu data doesn't record ${c.allergen}, so no dish can be called ${c.allergen}-free here. Please check with the restaurant.`;
    case "total":
      return `Correction: the order total is ₹${c.actual.toLocaleString("en-IN")}, as in the preview, not ₹${c.said.toLocaleString("en-IN")}.`;
    case "invented_dish":
      return `Note: no dish called "${c.name}" is on Twiggy's menus. Only dishes shown in the results or a menu can be ordered.`;
    case "eta":
      return `Note: ${c.dish} takes about ${c.actual} min to reach you, not ${c.said}.`;
    case "kitchen_promise":
      return "Correction: Twiggy can't pass cooking instructions to the restaurant, so the dish comes as listed. If that doesn't work for you, ask Genie for a dish that already fits.";
    case "unknown_fact":
      return {
        freshness: "Note: Twiggy's data doesn't say how or when a dish is prepared, so \"freshly made\" or \"arrives hot\" isn't something dabba can confirm.",
        hygiene: "Note: Twiggy's data has no hygiene ratings or certificates for restaurants, so dabba can't vouch for a kitchen's hygiene.",
        refund_timing: "Note: in this demo a cancelled UPI order shows as \"refunded (simulated)\"; dabba can't promise a refund amount or timeline beyond that.",
        rider_position: "Note: dabba shows the order's status and expected time, not where the rider is.",
        memory: "Correction: nothing was saved. Genie can't change your profile, allergies or preferences; this chat's rules apply to this chat. To keep them, edit your Profile page.",
        popularity: "Note: Twiggy's data has no sales, popularity or nutrition figures, so \"bestseller\", \"most popular\" or calorie claims aren't something dabba can confirm.",
        certainty: "Note: these dishes list none of the foods you avoid (label and name checked), but restaurant kitchens are shared, so nothing here is guaranteed free of them. If an allergy is severe, check with the restaurant.",
        sides: "Note: Twiggy's menus don't list sides or what comes with a dish, so dabba can't confirm that.",
      }[c.topic];
  }
}

/** "How many can I get for ₹400?": code divides by the price of what's in the dabba, so the count is never guessed. */
async function howManyLine(actor: Actor, userText: string) {
  const n = howManyFor(userText);
  if (n == null) return "";
  const cart = await viewCart(actor);
  if (!cart.items.length) return `\nThey asked how many fit in ${inr(n)}. Answer with whole numbers from the prices in your last results (₹${n} ÷ price, rounded down); this is a question, not a new budget.`;
  const lines = cart.items.map((i) => `${Math.floor(n / i.unit_price)} × ${i.name} (₹${i.unit_price} each)`);
  return `\nThey asked how many fit in ${inr(n)}. Worked out in code from the dabba's prices: ${lines.join("; ")}. Say that; this is a question, not a new budget, so don't change the cart or their limit unless they ask.`;
}

/** "Is that under 250?": code works out the answer from the cart, so the model can't get the sum wrong. */
async function priceQuestionLine(actor: Actor, userText: string) {
  const n = priceQuestion(userText);
  if (n == null) return "";
  const cart = await viewCart(actor);
  if (!cart.items.length) return `\nThey asked about a price of ${inr(n)}, but the cart is empty. Say so; this is a question, not a new budget.`;
  const gap = cart.total - n;
  const verdict = gap === 0 ? `exactly ${inr(n)}` : gap < 0 ? `${inr(-gap)} under ${inr(n)}` : `${inr(gap)} over ${inr(n)}`;
  return `\nThey asked whether the cart is within ${inr(n)}. Answer from the cart: the total is ${inr(cart.total)}, ${verdict}. This is a question, not a new budget: don't change their limit or the cart unless they ask.`;
}

/** Each dish's own delivery time, from this turn's search, menu and cart results. */
function dishEtasFrom(calls: readonly { name: string; ok: boolean; result?: unknown }[]) {
  const out: { name: string; eta: number }[] = [];
  const take = (d: unknown) => {
    const x = d as { name?: string; eta_minutes?: number };
    if (typeof x?.name === "string" && typeof x.eta_minutes === "number") out.push({ name: x.name, eta: x.eta_minutes });
  };
  for (const c of calls) {
    if (!c.ok || !c.result) continue;
    const r = c.result as { restaurants?: { top_dishes?: unknown[] }[]; dishes?: unknown[]; safe_instead?: unknown[] };
    r.restaurants?.forEach((x) => x.top_dishes?.forEach(take));
    r.dishes?.forEach(take);
    r.safe_instead?.forEach(take);
  }
  return out;
}

/** Every dish name on Twiggy's menus, for checking replies against. */
async function knownDishNames() {
  const cat = await loadCatalogue();
  return [...new Set([...cat.dishes.values()].map((d) => d.name))];
}

/** Take the conversation for one turn; false if another turn holds it. Expires after 150 s. */
async function claimConversation(actor: Actor, conversationId: string): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .update(schema.conversations)
    .set({ busyUntil: new Date(now.getTime() + 150_000) })
    .where(
      and(
        eq(schema.conversations.id, conversationId),
        eq(schema.conversations.userId, actor.id),
        or(isNull(schema.conversations.busyUntil), lt(schema.conversations.busyUntil, now)),
      ),
    )
    .returning({ id: schema.conversations.id });
  if (rows.length) return true;
  // A conversation that doesn't exist (or isn't theirs) isn't busy: loadConversation decides.
  const [c] = await db.select({ id: schema.conversations.id }).from(schema.conversations).where(and(eq(schema.conversations.id, conversationId), eq(schema.conversations.userId, actor.id)));
  return !c;
}

async function releaseConversation(conversationId: string) {
  await db.update(schema.conversations).set({ busyUntil: null }).where(eq(schema.conversations.id, conversationId));
}

/** The stated time/spice check for one dish; an unknown dish passes here (the server refuses it). */
/** Names of dishes an open restaurant in the person's city has that fit their diet and allergies (as in this chat). */
async function soldHereFor(actor: Actor, limits: SessionLimits) {
  const cat = await loadCatalogue();
  const profile = { diet: stricterDiet(actor.diet, (limits.diet as Diet | undefined) ?? actor.diet), allergens: normaliseAllergens([...actor.allergens, ...(limits.avoidAllergens ?? [])]) };
  const out: string[] = [];
  for (const d of cat.dishes.values()) {
    const r = cat.restaurants.get(d.restaurantId);
    if (r && r.city === actor.address.city && r.isOpen && dishViolations(d, profile).length === 0) out.push(d.name);
  }
  return out;
}

/** The restaurant a dish belongs to ("" if unknown: the server refuses unknown dishes anyway). */
async function restaurantOf(dishId: string) {
  try {
    return (await getDish(dishId)).restaurantId;
  } catch {
    return "";
  }
}

/**
 * The dish "less spicy" is measured against: the one named (being removed), else the only dish in
 * the cart, else its spiciest. With whether its restaurant has a milder dish that fits this person.
 */
async function milderReference(actor: Actor, limits: SessionLimits, dishId?: string): Promise<MilderRef | undefined> {
  const cart = await viewCart(actor);
  if (!cart.restaurant || !cart.items.length) return undefined;
  const line = dishId ? cart.items.find((i) => i.dish_id === dishId.toUpperCase()) : [...cart.items].sort((a, b) => b.spice_level - a.spice_level)[0];
  if (!line) return undefined;
  const cat = await loadCatalogue();
  const profile = { diet: stricterDiet(actor.diet, (limits.diet as Diet | undefined) ?? actor.diet), allergens: normaliseAllergens([...actor.allergens, ...(limits.avoidAllergens ?? [])]) };
  const sameRestaurantHasMilder = (cat.dishesByRestaurant.get(cart.restaurant.restaurant_id) ?? []).some((d) => d.spiceLevel < line.spice_level && dishViolations(d, profile).length === 0);
  const course = dishCourse(line.name, cat.restaurants.get(cart.restaurant.restaurant_id)?.cuisine);
  const sameCourse = (d: { name: string }) => dishCourse(d.name, cat.restaurants.get(cart.restaurant!.restaurant_id)?.cuisine) === course;
  const sameRestaurantHasMilderSameCourse = (cat.dishesByRestaurant.get(cart.restaurant.restaurant_id) ?? []).some((d) => d.spiceLevel < line.spice_level && sameCourse(d) && dishViolations(d, profile).length === 0);
  return { dishId: line.dish_id, name: line.name, spiceLevel: line.spice_level, restaurantId: cart.restaurant.restaurant_id, restaurantName: cart.restaurant.name, sameRestaurantHasMilder: sameRestaurantHasMilder && sameRestaurantHasMilderSameCourse, course };
}

/** For "double it": the dish's quantity in the cart now and twice that, if the message asks to double and the dish is there. */
async function doubledLine(actor: Actor, dishId: string, userText: string) {
  if (!dishId) return undefined;
  const line = (await viewCart(actor)).items.find((i) => i.dish_id === dishId.toUpperCase());
  const target = line ? relativeQuantity(normaliseIndic(userText), line.quantity) : undefined;
  return line && target ? { current: line.quantity, target } : undefined;
}

/** The quantity the person said for this dish in this message, if any; an unknown dish has none. */
async function statedQuantityOf(dishId: string, userText: string) {
  try {
    return statedQuantity(userText, (await getDish(dishId)).name);
  } catch {
    return undefined;
  }
}

async function statedFitOf(actor: Actor, dishId: string, limits: SessionLimits) {
  try {
    const d = await getDish(dishId);
    const r = await getRestaurant(d.restaurantId);
    return decideStatedFit({ name: d.name, spiceLevel: d.spiceLevel, etaMinutes: dishView(d, r, actor.address).eta_minutes }, limits);
  } catch {
    return { allow: true as const };
  }
}
