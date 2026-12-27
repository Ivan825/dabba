import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { ErrorCode } from "@/lib/commerce/errors";
import type { Actor } from "@/lib/commerce/users";
import { defaultAddress } from "@/lib/geo";
import { createTwiggyServer, SERVER_INSTRUCTIONS } from "@/mcp/server";

/**
 * Content for the public developer docs (/docs). The tool reference is read from the MCP server an
 * assistant actually talks to, so the page can't drift from the code; error codes are checked against
 * the ErrorCode union by a test.
 */

export type DocParam = { name: string; type: string; required: boolean; description: string };
export type DocTool = { name: string; title: string; description: string; readOnly: boolean; destructive: boolean; params: DocParam[] };

/** A customer account with no rules of its own: only used to list the tools, never to call them. */
const LISTING_ACTOR = {
  id: "00000000-0000-4000-8000-000000000000",
  name: "Docs",
  email: "docs@dabba.invalid",
  diet: "nonveg",
  allergens: [],
  defaultBudget: 500,
  address: defaultAddress("Bengaluru"),
  preferences: {},
  household: [],
} as unknown as Actor;

type JsonSchema = { type?: string | string[]; description?: string; enum?: unknown[]; items?: JsonSchema; anyOf?: JsonSchema[]; properties?: Record<string, JsonSchema>; required?: string[] };

function typeOf(s: JsonSchema): string {
  if (s.enum) return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  if (s.anyOf) return s.anyOf.map(typeOf).join(" | ");
  if (s.type === "array") return `${s.items ? typeOf(s.items) : "any"}[]`;
  return Array.isArray(s.type) ? s.type.join(" | ") : (s.type ?? "any");
}

export async function listPublicTools(): Promise<DocTool[]> {
  const server = createTwiggyServer(LISTING_ACTOR, { requestId: `docs_${crypto.randomUUID().slice(0, 12)}` });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "dabba-docs", version: "1.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    const { tools } = await client.listTools();
    return tools.map((t) => {
      const schema = t.inputSchema as JsonSchema;
      const required = new Set(schema.required ?? []);
      return {
        name: t.name,
        title: t.title ?? t.name,
        description: t.description ?? "",
        readOnly: !!t.annotations?.readOnlyHint,
        destructive: !!t.annotations?.destructiveHint,
        params: Object.entries(schema.properties ?? {}).map(([name, p]) => ({ name, type: typeOf(p), required: required.has(name), description: p.description ?? "" })),
      };
    });
  } finally {
    await client.close().catch(() => {});
  }
}

export { SERVER_INSTRUCTIONS };

/** What each refusal means and what the caller should do next. Every ErrorCode has one (tested). */
export const ERROR_DOCS: Record<ErrorCode, { meaning: string; next: string }> = {
  INVALID_INPUT: { meaning: "An argument is missing, has the wrong type, or is an unknown key (a misspelt safety filter is refused, never ignored).", next: "Fix the argument named in the message and call again." },
  NOT_FOUND: { meaning: "No restaurant, dish, order or preview with that id (or, for get_menu, that name).", next: "Search again and use an id from the results." },
  RESTAURANT_CLOSED: { meaning: "The restaurant isn't taking orders now.", next: "Pick an open restaurant; search only returns open ones unless include_closed is set." },
  OUT_OF_AREA: { meaning: "The restaurant doesn't deliver to the person's address (Twiggy delivers within a city).", next: "Search in the person's own city." },
  SOLD_OUT: { meaning: "The kitchen marked this dish sold out.", next: "Offer another dish; the menu lists what is still available." },
  DISH_UNSAFE: { meaning: "The dish breaks the person's diet or contains one of their allergens. This is enforced by code and cannot be overridden by any argument.", next: "Offer one of the safe alternatives returned with the error." },
  CART_EMPTY: { meaning: "There is nothing in the cart to preview or place.", next: "Add a dish first." },
  CART_OTHER_RESTAURANT: { meaning: "The cart already holds dishes from another restaurant.", next: "Ask the person; pass replace_cart only if they agree to start over." },
  QUANTITY_INVALID: { meaning: "The quantity isn't a whole number in range for one line.", next: "Use a quantity from 1 to the maximum in the message; to remove a dish, call add_to_cart with mode \"set\" and quantity 0." },
  OVER_LIMIT: { meaning: "The cart would go over a price or delivery-time limit the person stated.", next: "Suggest cheaper or faster dishes; only the person can raise their own limit." },
  IDEMPOTENCY_KEY_REUSED: { meaning: "The same idempotency key was sent with different arguments.", next: "Use a new key for a new request; resend the identical request to retry." },
  DELEGATION_LIMIT: { meaning: "This assistant's token isn't allowed to do this: some actions are only for the person, and the account holder can limit what an assistant may spend.", next: "Tell the person; they can do it themselves on dabba or change the limit on the Connect page." },
  CART_CHANGED: { meaning: "The cart changed after the preview, so that preview no longer describes what would be ordered.", next: "Call preview_order again and show the new total." },
  CONFIRMATION_REQUIRED: { meaning: "place_order was called without a confirmation id.", next: "Call preview_order, show it, and pass its confirmation_id after the person says yes." },
  CONFIRMATION_NOT_FOUND: { meaning: "The confirmation id doesn't exist or belongs to someone else.", next: "Use the id from this person's latest preview." },
  CONFIRMATION_EXPIRED: { meaning: "The preview is more than 10 minutes old.", next: "Preview again; prices and availability are re-checked." },
  CONFIRMATION_USED: { meaning: "That preview has already been placed. It can't place a second order.", next: "Track the existing order, or start a new cart." },
  NOT_A_YES: { meaning: "user_said isn't a clear yes to this order (for example \"yes but make it two\", \"maybe\", or a question).", next: "Show the preview again and wait for a plain yes, or make the change first." },
  ACK_REQUIRED: { meaning: "The order needs the person's explicit say-so first, for example because it is over their usual budget.", next: "Ask again, stating the amount; only on a yes, call place_order with the acknowledgements listed in the message." },
  SECOND_CONFIRMATION_REQUIRED: { meaning: "The order is above ₹2,000. Nothing was placed; a one-time code bound to this preview was issued.", next: "Ask the person a second time and call place_order again with the code." },
  STEP_UP_INVALID: { meaning: "The second-confirmation code is wrong, used, or for another preview.", next: "Call place_order once more without a code to get a fresh one." },
  NEEDS_APPROVAL: { meaning: "The account holder asked to approve this assistant's orders on dabba first.", next: "Tell the person to approve it on dabba; nothing is placed until they do." },
  APPROVAL_DECLINED: { meaning: "The account holder declined this order on dabba.", next: "Don't retry; ask the person what they want instead." },
  PASSKEY_REQUIRED: { meaning: "This account requires a passkey to approve orders, and none was used.", next: "The person approves on dabba with their passkey." },
  MEAL_PLAN_HELD: { meaning: "A scheduled meal can't be placed as planned, for example because the address has moved to another city or a dish no longer fits the person's rules.", next: "Show the reason; the person can plan that meal again or skip it." },
  CANNOT_CANCEL: { meaning: "Orders can be cancelled until the kitchen starts preparing them; this one is past that point.", next: "Tell the person; support can help with a problem after delivery." },
  FORBIDDEN: { meaning: "This token can't do that (for example a kitchen tool on a customer token).", next: "Use the person's own token for their orders." },
};
