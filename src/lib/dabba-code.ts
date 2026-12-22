/**
 * The dabbawala-style code painted on an order, e.g. "BEN·R073·9GL": city · kitchen · order, like the
 * painted codes Mumbai's dabbawalas use to route tiffins without a wrong delivery.
 * Plain function, no React: used by server pages and by the client order tracker alike.
 */
export function dabbaCode(o: { order_id: string; restaurant: { restaurant_id: string }; deliver_to?: string }) {
  const city = (o.deliver_to?.split(",").pop()?.trim() ?? "").slice(0, 3).toUpperCase() || "TWG";
  return `${city}·${o.restaurant.restaurant_id}·${o.order_id.slice(4, 7).toUpperCase()}`;
}
