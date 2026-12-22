/**
 * Decisions Genie's code makes about the conversation, without asking the model:
 * did the person say yes, and what limits did they state. Pure functions, unit-tested.
 */
import type { PendingConfirmation, SessionLimits } from "@/db/schema";
import { interpretQuery } from "@/lib/commerce/catalogue";
import { HIGH_VALUE_THRESHOLD, normaliseAllergens } from "@/lib/safety";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s']/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const YES = [
  "yes", "y", "yeah", "yep", "yup", "ya", "yah", "sure", "ok", "okay", "k", "confirm", "confirmed", "go ahead", "go for it",
  "place it", "place the order", "place order", "order it", "do it", "done", "absolutely", "definitely", "correct", "right",
  "sounds good", "looks good", "perfect", "great", "please do", "proceed", "book it", "lets go", "let's go",
  // Hinglish
  "haan", "han", "ha", "haa", "haanji", "haan ji", "ji", "ji haan", "theek hai", "thik hai", "theek h", "thik h", "kar do", "karo",
  "kardo", "order karo", "order kar do", "chalega", "bilkul", "pakka", "sahi hai", "done hai",
];
const NO_OR_CHANGE =
  /\b(no|nope|nah|not|don't|dont|do not|wait|hold on|stop|cancel|change|instead|but|remove|add|swap|replace|less|more|another|different|nahi|nahin|na|mat|ruko|ruk|badlo|hatao|aur)\b/;

/**
 * True only for a short, unambiguous yes. "Yes but make it two" is not a yes to the preview:
 * it is an edit, which changes the cart and needs a fresh preview anyway.
 */
export function isAffirmative(text: string): boolean {
  const t = norm(text);
  if (!t || t.length > 80) return false;
  if (NO_OR_CHANGE.test(t)) return false;
  const words = t.replace(/\b(please|pls|plz|now|thanks|thank you|bhai|yaar|ji)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!words) return /\bji\b/.test(t);
  return YES.some((y) => words === y || words.startsWith(`${y} `) || words.endsWith(` ${y}`)) && words.split(" ").length <= 8;
}

/** Limits the person stated in this message, read in code before the model sees it. */
export function limitsFromMessage(text: string): SessionLimits {
  const { filters } = interpretQuery(text, {});
  const out: SessionLimits = {};
  const allergens = normaliseAllergens(filters.avoid_allergens ?? []);
  if (allergens.length) out.avoidAllergens = allergens;
  // "under ₹300" in a request is read as a cap on the order total (the stricter reading).
  if (filters.max_price != null) out.maxTotal = filters.max_price;
  return out;
}

/** Merge limits; they only ever tighten. */
export function mergeLimits(a: SessionLimits, b: SessionLimits): SessionLimits {
  const avoid = normaliseAllergens([...(a.avoidAllergens ?? []), ...(b.avoidAllergens ?? [])]);
  const caps = [a.maxTotal, b.maxTotal].filter((x): x is number => typeof x === "number" && x > 0);
  return { ...(avoid.length ? { avoidAllergens: avoid } : {}), ...(caps.length ? { maxTotal: Math.min(...caps) } : {}) };
}

export type PlaceDecision =
  | { allow: true; acknowledgements: string[] }
  | { allow: false; reason: string; askAgain?: boolean };

/**
 * May Genie place this order now? Only if the person said yes after seeing the preview,
 * twice when the total is above ₹2,000, and the model is placing the confirmation they saw.
 * The acknowledgements sent to the server come from here, never from the model.
 */
export function decidePlace(pending: PendingConfirmation | null, confirmationId: string | undefined, lastUserSaidYes: boolean): PlaceDecision {
  if (!pending) {
    return { allow: false, reason: "No order preview has been shown in this conversation. Call preview_order and show it to the person first." };
  }
  if (confirmationId && confirmationId !== pending.confirmationId) {
    return { allow: false, reason: "That is not the confirmation the person was shown. Use the latest preview_order result." };
  }
  if (!lastUserSaidYes || pending.yeses < 1) {
    return { allow: false, reason: "The person has not said yes to this preview. Show the preview and wait for an explicit yes." };
  }
  const highValue = pending.requiredAcks.includes("HIGH_VALUE") || pending.total > HIGH_VALUE_THRESHOLD;
  if (highValue && pending.yeses < 2) {
    return {
      allow: false,
      askAgain: true,
      reason: `The total is ₹${pending.total.toLocaleString("en-IN")}, above ₹2,000. Ask the person to confirm a second time, stating the amount, and wait for another yes.`,
    };
  }
  return { allow: true, acknowledgements: pending.requiredAcks };
}
