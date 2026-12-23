import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { usualOrders } from "@/agent/context";
import { starterPrompts } from "@/agent/starters";
import { GenieChat } from "@/components/genie/chat";
import { SiteNav } from "@/components/site-nav";
import { db, schema } from "@/db";
import { currentActor } from "@/lib/auth";
import { viewCart } from "@/lib/commerce/cart";
import { trackOrder } from "@/lib/commerce/orders";

export const metadata = { title: "Chat with Genie" };

export default async function GeniePage() {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/app");

  const [cart, usual, conversations, [active]] = await Promise.all([
    viewCart(actor),
    usualOrders(actor),
    db
      .select({ id: schema.conversations.id, title: schema.conversations.title })
      .from(schema.conversations)
      .where(eq(schema.conversations.userId, actor.id))
      .orderBy(desc(schema.conversations.updatedAt))
      .limit(8),
    db
      .select({ id: schema.orders.id })
      .from(schema.orders)
      .where(eq(schema.orders.userId, actor.id))
      .orderBy(desc(schema.orders.placedAt))
      .limit(1),
  ]);
  const suggestions = await starterPrompts(actor, usual[0]?.restaurant);
  let activeOrder = null;
  if (active) {
    const o = await trackOrder(actor, active.id);
    if (["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY"].includes(o.status)) activeOrder = o;
  }

  return (
    <>
      <SiteNav active="/app" />
      <GenieChat
        name={actor.name}
        diet={actor.diet}
        allergens={actor.allergens}
        budget={actor.defaultBudget}
        address={actor.address.line}
        initialCart={cart.items.length ? cart : null}
        usual={usual.map((u) => ({ name: u.name, restaurant: u.restaurant }))}
        activeOrder={activeOrder}
        conversations={conversations}
        suggestions={suggestions}
      />
    </>
  );
}
