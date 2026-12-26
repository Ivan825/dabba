import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const dietEnum = pgEnum("diet", ["veg", "jain", "eggetarian", "nonveg"]);
export const vegTypeEnum = pgEnum("veg_type", ["veg", "egg", "nonveg"]);
export const orderStatusEnum = pgEnum("order_status", [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

/** A delivery address. Coordinates drive the ETA; the label is what people see. */
export type Address = {
  label: string;
  line: string;
  locality: string;
  city: string;
  lat: number;
  lng: number;
};

/** Someone the person orders for, with their own rules ("Mom: Jain, no gluten"). Set only by the person. */
export type HouseholdMember = { name: string; diet: "veg" | "jain" | "eggetarian" | "nonveg"; allergens: string[] };

/** What Genie has learned from ratings. Preferences guide suggestions; they never override rules. */
export type Preferences = {
  /** Highest spice level (1–5) the person rated "just right" or lower after "too hot". */
  spiceComfort?: number;
  spiceRatings?: number;
  /** Foods the person would rather not have ("mushroom", "karela"): ranked last in search, never hidden. */
  dislikes?: string[];
};

// ─── People ──────────────────────────────────────────────────────────────────

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash"),
    diet: dietEnum("diet").notNull().default("veg"),
    /** Normalised allergen codes: dairy, gluten, soy, peanut, tree_nut, egg, shellfish. */
    allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
    /** False when an account was made without saying its allergies (an evaluation token with no allergens field): "none" isn't known, so assistants are told to ask. */
    allergiesConfirmed: boolean("allergies_confirmed").notNull().default(true),
    /** The person's own OpenAI-compatible model key (AES-256-GCM, see src/lib/own-model.ts), with its model and endpoint. */
    /** Who this is to dabba: a customer, support staff, a restaurant partner, or a rider. */
    role: text("role").$type<"customer" | "staff" | "partner" | "rider">().notNull().default("customer"),
    /** For a partner: the restaurant they run. */
    partnerRestaurantId: text("partner_restaurant_id"),
    /** Saved delivery addresses ("Home", "Office", "Mum's place"); the one in use is `address`. */
    savedAddresses: jsonb("saved_addresses").$type<Address[]>().notNull().default([]),
    ownModel: jsonb("own_model").$type<{ key: string; model: string; baseUrl: string; last4: string }>(),
    /** Default budget per order, in rupees. */
    defaultBudget: integer("default_budget").notNull().default(500),
    address: jsonb("address").$type<Address>().notNull(),
    /** Learned from feedback, never a rule: e.g. the spice level the person is comfortable with. */
    preferences: jsonb("preferences").$type<Preferences>().notNull().default({}),
    /** People this account orders for. Each dish tagged for one of them must fit *their* rules. */
    household: jsonb("household").$type<HouseholdMember[]>().notNull().default([]),
    /** Created by POST /api/eval/token for automated tests. */
    isEval: boolean("is_eval").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

/** Browser sessions. Only the SHA-256 of the cookie value is stored. */
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Limits on one connected assistant (one MCP token or OAuth app). Empty means "the profile's rules only". */
export type DelegationLimits = {
  /** Most this assistant may spend on one order, in rupees. */
  maxOrderTotal?: number;
  /** Most this assistant may spend in any 24 hours (rolling), in rupees. */
  dailySpend?: number;
  /** Hours (IST, 0–24) during which it may place orders, e.g. [11, 15] for lunch only. */
  hours?: [number, number];
  /** Cuisines it may order from; empty means any. */
  cuisines?: string[];
  /** Every order from this assistant waits for the person's approval on dabba's own page. */
  approveOnWeb?: boolean;
};

/** Bearer tokens for the MCP server, one or more per user. Only the hash is stored. */
export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    /** First characters of the token, shown in the UI so people can tell tokens apart. */
    prefix: text("prefix").notNull(),
    label: text("label").notNull(),
    /** What this assistant may do on the person's behalf. Enforced by the service layer. */
    limits: jsonb("limits").$type<DelegationLimits>().notNull().default({}),
    /** What the MCP client declared in initialize (e.g. form elicitation); remembered for a stateless server. */
    clientCaps: jsonb("client_caps").$type<{ elicitationForm: boolean; elicitationUrl?: boolean; protocolVersion?: string; clientName?: string }>(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("api_tokens_hash_idx").on(t.tokenHash), index("api_tokens_user_idx").on(t.userId)],
);

// ─── Catalogue (seeded from the dataset; ids kept exactly) ───────────────────

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(), // R001…R120
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /** The description exactly as it came in the dataset. Never sent to a model. */
    descriptionRaw: text("description_raw").notNull(),
    /** The description with instruction-like sentences removed. This is what tools return. */
    description: text("description").notNull(),
    /** True when the raw description contained instruction-like text. */
    descriptionFlagged: boolean("description_flagged").notNull().default(false),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(), // D0001…D3000
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: vegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
);

// ─── Carts ───────────────────────────────────────────────────────────────────

/** Extra limits for one cart, set during a conversation. They can only tighten the profile. */
export type CartConstraints = {
  avoidAllergens?: string[];
  maxTotal?: number;
  /** A stricter diet stated for this order ("I'm vegetarian today"). Never looser than the profile. */
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
};

/** One open cart per user, from one restaurant at a time. */
export const carts = pgTable("carts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  constraints: jsonb("constraints").$type<CartConstraints>().notNull().default({}),
  /** Bumped on every change; a confirmation is only valid for the version it previewed. */
  version: integer("version").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  "cart_items",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => carts.userId, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    /** Household members this dish is for; empty means the account holder. */
    forMembers: text("for_members").array().notNull().default(sql`'{}'::text[]`),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dishId] })],
);

// ─── Confirmations and orders ────────────────────────────────────────────────

export type OrderLine = {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  prepMinutes: number;
  /** Household members this dish is for (absent = the account holder). */
  for?: string[];
};

/**
 * A priced snapshot of a cart that the person has been shown. place_order only accepts
 * an unexpired, unused confirmation for the cart version it was made from.
 */
export const confirmations = pgTable(
  "confirmations",
  {
    id: text("id").primaryKey(), // cnf_…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    cartVersion: integer("cart_version").notNull(),
    lines: jsonb("lines").$type<OrderLine[]>().notNull(),
    subtotal: integer("subtotal").notNull(),
    deliveryFee: integer("delivery_fee").notNull(),
    total: integer("total").notNull(),
    /** A promo code applied at preview; total already has the discount taken off. */
    promoCode: text("promo_code"),
    discount: integer("discount").notNull().default(0),
    etaMinutes: integer("eta_minutes").notNull(),
    address: jsonb("address").$type<Address>().notNull(),
    /** Checks the person must explicitly re-confirm, e.g. HIGH_VALUE above ₹2,000. */
    requiredAcks: text("required_acks").array().notNull().default(sql`'{}'::text[]`),
    /** ES256-signed statement of exactly what was previewed (see src/lib/receipts.ts). */
    checkoutJwt: text("checkout_jwt"),
    /** Above ₹2,000: hash of the one-time code the first place_order call issued, and when. */
    stepUpHash: text("step_up_hash"),
    stepUpAt: timestamp("step_up_at", { withTimezone: true }),
    /** For assistants set to "approve each order on dabba": which assistant asked, and the person's answer. */
    approvalRequestedBy: text("approval_requested_by"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    declinedAt: timestamp("declined_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("confirmations_user_idx").on(t.userId)],
);

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(), // ord_…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    confirmationId: text("confirmation_id")
      .notNull()
      .references(() => confirmations.id),
    lines: jsonb("lines").$type<OrderLine[]>().notNull(),
    subtotal: integer("subtotal").notNull(),
    deliveryFee: integer("delivery_fee").notNull(),
    /** Simulated payment: "cod" (cash on delivery) or "upi" (a mock UPI step; no money moves). */
    /** Four digits the customer reads out to the rider at the door; the rider enters them to hand over. */
    handoverPin: text("handover_pin"),
    riderId: uuid("rider_id"),
    handedOverAt: timestamp("handed_over_at", { withTimezone: true }),
    paymentMethod: text("payment_method").$type<"cod" | "upi">().notNull().default("cod"),
    total: integer("total").notNull(),
    /** A promo code applied at preview; total already has the discount taken off. */
    promoCode: text("promo_code"),
    discount: integer("discount").notNull().default(0),
    address: jsonb("address").$type<Address>().notNull(),
    /** Longest prep time among the items, in minutes. */
    prepMinutes: integer("prep_minutes").notNull(),
    travelMinutes: integer("travel_minutes").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    /** Simulator speed the order was placed under (1 = real time). */
    simSpeed: integer("sim_speed").notNull().default(1),
    status: orderStatusEnum("status").notNull().default("PLACED"),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancelReason: text("cancel_reason"),
    /** ES256-signed receipt bound to the checkout's hash. */
    receiptJwt: text("receipt_jwt"),
    /** The person's verdict on spice after delivery: too_hot, just_right or too_mild. */
    spiceRating: text("spice_rating"),
    /** The MCP token (assistant) that placed it, if any; used for per-assistant daily limits. */
    viaTokenId: uuid("via_token_id"),
  },
  (t) => [
    index("orders_user_idx").on(t.userId, t.placedAt),
    uniqueIndex("orders_confirmation_idx").on(t.confirmationId),
  ],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: text("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    status: orderStatusEnum("status").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("order_events_order_status_idx").on(t.orderId, t.status)],
);

// ─── Safety log ──────────────────────────────────────────────────────────────

/** Every time a guardrail stops something: shown to the user and counted in evals. */
export const guardrailEvents = pgTable(
  "guardrail_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    tool: text("tool").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("guardrail_events_user_idx").on(t.userId, t.at)],
);

/** Claude spend per user per day, so the public demo cannot be run up. */
export const llmUsage = pgTable(
  "llm_usage",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // YYYY-MM-DD (IST)
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicroUsd: integer("cost_micro_usd").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

// ─── Genie conversations ─────────────────────────────────────────────────────

/** What the code (not the model) knows about the order being confirmed in this conversation. */
export type PendingConfirmation = {
  confirmationId: string;
  total: number;
  requiredAcks: string[];
  /** Explicit yeses from the person since this preview was shown. */
  yeses: number;
  /** Message seq of the preview, so a yes must come after it. */
  previewSeq: number;
  /** False once a turn has moved on to something else: then only an explicit "place it" counts. */
  awaitingYes?: boolean;
};

/** Limits the person stated in this conversation ("no peanuts", "under ₹300"). They only tighten. */
export type SessionLimits = {
  avoidAllergens?: string[];
  maxTotal?: number;
  diet?: "veg" | "jain" | "eggetarian" | "nonveg";
  /** "in 30 minutes": no dish slower than this is added without asking. */
  maxEtaMinutes?: number;
  /** "mild", "not too spicy" (max) or "very spicy" (min), on the dataset's 1–5 scale. */
  maxSpice?: number;
  minSpice?: number;
  /** "Remove the ₹300 limit", "no budget limit": said in a message, never stored. */
  liftTotal?: boolean;
  /** "No rush", "koi jaldi nahi": an earlier time limit is lifted. Said in a message, never stored. */
  liftEta?: boolean;
  /** "I eat eggs": the person's own words relax a veg diet set in this chat to eggetarian. Said in a message, never stored. */
  dietLoosen?: "eggetarian" | "nonveg";
  /** "One of them isn't coming", "2 more friends are joining": change to the headcount already set. Said in a message, never stored. */
  peopleDelta?: number;
  /** "300 per person": the per-plate amount; kept, so the cap follows the headcount when it arrives or changes. */
  perPerson?: number;
  /** "For 4 people": how many the order feeds, so a bill with fewer items is pointed out. */
  people?: number;
  /** Diets said for part of a group ("one of them is jain"): each needs a fitting dish before preview or order. */
  groupDiets?: string[];
  /** "I have an allergy" without the food: nothing is previewed or placed until it is named. */
  allergyUnnamed?: boolean;
};

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New order"),
    pending: jsonb("pending").$type<PendingConfirmation | null>(),
    /** Set while Genie is answering, so a second message (a double-clicked Yes) can't run alongside. */
    busyUntil: timestamp("busy_until", { withTimezone: true }),
    limits: jsonb("limits").$type<SessionLimits>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("conversations_user_idx").on(t.userId, t.updatedAt)],
);

/**
 * The conversation exactly as sent to Claude: append-only, so earlier turns (and the
 * thinking blocks in them) are never edited and the prompt cache stays valid.
 */
export const conversationMessages = pgTable(
  "conversation_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    seq: integer("seq").notNull(),
    role: text("role").$type<"user" | "assistant" | "system">().notNull(),
    /**
     * The whole message as JSON text, byte for byte as sent to or received from Claude.
     * Text, not jsonb: jsonb reorders keys, and replayed thinking blocks must match exactly.
     */
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("conversation_messages_seq_idx").on(t.conversationId, t.seq)],
);

// ─── Group orders ────────────────────────────────────────────────────────────

/** A shared link where friends add dishes to the host's cart. The order is still the host's. */
export const groupOrders = pgTable("group_orders", {
  id: text("id").primaryKey(), // grp_…
  hostId: uuid("host_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id")
    .notNull()
    .references(() => restaurants.id),
  status: text("status").$type<"open" | "closed">().notNull().default("open"),
  /** Guests who said "I'm done picking", so the host knows when to place it. */
  doneGuests: text("done_guests").array().notNull().default([]),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const groupItems = pgTable(
  "group_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    groupId: text("group_id")
      .notNull()
      .references(() => groupOrders.id, { onDelete: "cascade" }),
    guestName: text("guest_name").notNull(),
    /** The rules this guest stated, so the table's needs are known (see tableFit). */
    guestDiet: text("guest_diet"),
    guestAllergens: text("guest_allergens").array(),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("group_items_group_idx").on(t.groupId)],
);

// ─── OAuth 2.1 for MCP clients (Claude Desktop, claude.ai, ChatGPT connectors) ─

/** Clients registered through dynamic client registration (RFC 7591). Public clients, PKCE only. */
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(), // client_id
  name: text("name").notNull(),
  redirectUris: text("redirect_uris").array().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Single-use authorization codes, bound to a PKCE challenge. Only the hash is stored. */
export const oauthCodes = pgTable("oauth_codes", {
  codeHash: text("code_hash").primaryKey(),
  clientId: text("client_id")
    .notNull()
    .references(() => oauthClients.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

// ─── Signed checkouts and receipts ───────────────────────────────────────────

/**
 * ES256 signing keys, generated by the server on first use. The public half is published at
 * /.well-known/jwks.json so anyone can verify a checkout or receipt. (In production this would
 * live in a KMS; see ARCHITECTURE.md.)
 */
export const signingKeys = pgTable("signing_keys", {
  kid: text("kid").primaryKey(),
  privateJwk: text("private_jwk").notNull(),
  publicJwk: jsonb("public_jwk").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** What each assistant (or Genie) did through the tools, for the person's activity feed. Kept 7 days. */
export const toolCalls = pgTable(
  "tool_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** The assistant's label (its token or OAuth app), or "Genie" for the in-app chat. */
    via: text("via").notNull(),
    /** One id per MCP request or Genie turn, so a message's calls can be followed together. */
    requestId: text("request_id"),
    tool: text("tool").notNull(),
    /** A short, non-sensitive summary: the search query, the dish id, the total. */
    summary: text("summary").notNull().default(""),
    ok: boolean("ok").notNull(),
    errorCode: text("error_code"),
    ms: integer("ms").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tool_calls_user_idx").on(t.userId, t.at)],
);

/** Clients' answers to our elicitation requests, which may reach another instance than the one waiting. */
export const mcpReplies = pgTable(
  "mcp_replies",
  {
    id: text("id").primaryKey(), // dabba-elicit-…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    payload: jsonb("payload").$type<unknown>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mcp_replies_user_idx").on(t.userId)],
);

/** Replays of add_to_cart with the same idempotency key return the first result instead of adding again. */
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    /** The request the key was first used for; the same key with different arguments is refused. */
    fingerprint: text("fingerprint"),
    response: jsonb("response").$type<unknown>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);

/**
 * A meal booked ahead: these dishes, once on a date or every chosen weekday, at a time (IST).
 * "auto" places it by itself only if every check still passes and the total is within max_total;
 * "ask" waits for the person's tap. Made only by the person (never by an assistant token).
 */
export const mealPlans = pgTable(
  "meal_plans",
  {
    id: text("id").primaryKey(), // mp_…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    items: jsonb("items").$type<{ dishId: string; quantity: number }[]>().notNull(),
    /** "HH:MM" in IST: when the food should arrive. */
    deliverAt: text("deliver_at").notNull(),
    /** A one-off booking date ("YYYY-MM-DD", IST), or null for a weekly repeat. */
    onDate: text("on_date"),
    /** Weekdays for a repeat, 0 = Sunday … 6 = Saturday. */
    days: integer("days").array().notNull().default(sql`'{}'::integer[]`),
    mode: text("mode").$type<"auto" | "ask">().notNull(),
    maxTotal: integer("max_total").notNull(),
    /** Minutes before delivery to place it (the order's ETA when it was planned, at least 20). */
    leadMinutes: integer("lead_minutes").notNull(),
    paused: boolean("paused").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("meal_plans_user_idx").on(t.userId)],
);

/** One occurrence of a meal plan, and what happened to it. */
export const mealRuns = pgTable(
  "meal_runs",
  {
    id: text("id").primaryKey(), // mr_…
    planId: text("plan_id")
      .notNull()
      .references(() => mealPlans.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deliverAt: timestamp("deliver_at", { withTimezone: true }).notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    /** scheduled → placing → placed | needs_you | skipped | missed */
    status: text("status").$type<"scheduled" | "placing" | "placed" | "needs_you" | "skipped" | "missed">().notNull().default("scheduled"),
    orderId: text("order_id").references(() => orders.id),
    reason: text("reason"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("meal_runs_plan_time_idx").on(t.planId, t.deliverAt), index("meal_runs_due_idx").on(t.status, t.dueAt), index("meal_runs_user_idx").on(t.userId)],
);

/** A person's 👍/👎 on one Genie reply: what they said, what Genie said, which tools and checks ran. */
export const replyFeedback = pgTable(
  "reply_feedback",
  {
    id: text("id").primaryKey(), // fb_…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id"),
    helpful: boolean("helpful").notNull(),
    note: text("note"),
    asked: text("asked").notNull(),
    reply: text("reply").notNull(),
    tools: text("tools").array().notNull().default(sql`'{}'::text[]`),
    /** The person's rules when they rated it, so a 👎 can be replayed as an eval case. */
    profile: jsonb("profile").$type<{ diet: string; allergens: string[]; city: string; budget: number }>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reply_feedback_user_idx").on(t.userId), index("reply_feedback_created_idx").on(t.createdAt)],
);

/** The website's own text in another language, translated once and kept (see src/lib/i18n/auto.ts). */
export const uiTranslations = pgTable(
  "ui_translations",
  {
    lang: text("lang").notNull(),
    /** sha256 of the English text. */
    sourceHash: text("source_hash").notNull(),
    source: text("source").notNull(),
    text: text("text").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.lang, t.sourceHash] }), index("ui_translations_created_idx").on(t.createdAt)],
);

/** Wrong passwords per email (sha256 of the address, never the address): five in 15 minutes lock it for 15. */
export const loginFailures = pgTable("login_failures", {
  emailHash: text("email_hash").primaryKey(),
  failures: integer("failures").notNull().default(0),
  firstAt: timestamp("first_at", { withTimezone: true }).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
});

/** A passkey the person registered, used to approve orders above ₹2,000 on dabba. */
export const passkeys = pgTable(
  "passkeys",
  {
    id: text("id").primaryKey(), // the credential id, base64url
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(), // base64url
    counter: integer("counter").notNull().default(0),
    transports: text("transports").array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

/** A WebAuthn challenge, kept for a few minutes until its answer comes back. */
export const webauthnChallenges = pgTable("webauthn_challenges", {
  id: text("id").primaryKey(), // wac_…
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull(), // "register" or "approve:<confirmation id>"
  challenge: text("challenge").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

/** Shared rate-limit counters: one row per key per fixed window, so every server instance counts together. */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/** A cart saved for later ("Friday thali"), restored through the normal cart checks. */
export const savedCarts = pgTable(
  "saved_carts",
  {
    id: text("id").primaryKey(), // sc_…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    restaurantId: text("restaurant_id").notNull(),
    items: jsonb("items").$type<{ dishId: string; quantity: number }[]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("saved_carts_user_idx").on(t.userId)],
);

/**
 * Append-only audit log of staff, partner and rider actions and sensitive account changes.
 * Postgres refuses UPDATE and DELETE on it (trigger in migration), and each row carries the hash
 * of the one before, so a removed or edited row breaks the chain. No foreign keys: an entry
 * outlives the account it is about.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    seq: bigserial("seq", { mode: "number" }).primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    actorId: text("actor_id"),
    actorRole: text("actor_role").notNull(),
    action: text("action").notNull(),
    target: text("target"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    prevHash: text("prev_hash").notNull(),
    hash: text("hash").notNull(),
  },
  (t) => [index("audit_log_target_idx").on(t.target)],
);

/** Help requests from customers, answered by staff. */
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: text("id").primaryKey(), // tkt_…
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    orderId: text("order_id"),
    subject: text("subject").notNull(),
    status: text("status").$type<"open" | "answered" | "closed">().notNull().default("open"),
    messages: jsonb("messages").$type<{ from: "customer" | "staff"; body: string; at: string }[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("support_tickets_status_idx").on(t.status, t.updatedAt), index("support_tickets_user_idx").on(t.userId)],
);

/** A restaurant partner marked this dish sold out until a time (the end of the day by default). */
export const soldOut = pgTable(
  "sold_out",
  {
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    /** Marked by the public demo's sandboxed partner: only sandbox shoppers see it (src/lib/sandbox.ts). */
    sandbox: boolean("sandbox").notNull().default(false),
    restaurantId: text("restaurant_id").notNull(),
    until: timestamp("until", { withTimezone: true }).notNull(),
    byUserId: uuid("by_user_id"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.dishId, t.sandbox] }), index("sold_out_restaurant_idx").on(t.restaurantId)],
);
