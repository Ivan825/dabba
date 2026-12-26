/**
 * Short tool descriptions for Genie only (GENIE_SHORT_TOOLS=1). Genie's code already enforces most
 * of what the full descriptions explain to an outside assistant (yes detection, limits, previews),
 * so it can read less on every call. MCP clients always get the full descriptions. Off by default:
 * the published evals ran with the full ones.
 */
export const SHORT_TOOL_DESCRIPTIONS: Record<string, string> = {
  search_restaurants: "Find open restaurants and dishes in the person's city. Every dish returned already fits their diet and allergies. Pass their words as query; filters: max_price, max_eta_minutes, min/max_spice, cuisine, min_rating.",
  get_menu: "One restaurant's dishes that fit this person, with price, spice, allergens and ETA.",
  add_to_cart: 'Add a dish (one restaurant per cart). mode "set" sets the exact quantity; 0 removes it. Refuses unsafe dishes and over-limit totals, and says why.',
  view_cart: "The cart now: items, totals, ETA and the limits it is held to.",
  preview_order: "Price the cart and get a confirmation_id. Show the preview and wait for the person's yes.",
  place_order: "Place the previewed order with its confirmation_id, only after the person said yes to that preview.",
  track_order: "Status and ETA of an order; history {from,to} (YYYY-MM-DD) also lists past orders.",
  cancel_order: "Cancel an order the person asked to cancel, while it can still be cancelled.",
};

/** Characters ÷ 4: a rough token count, for comparing description sizes without an API call. */
export const roughTokens = (s: string) => Math.ceil(s.length / 4);
