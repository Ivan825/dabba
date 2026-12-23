import { redirect } from "next/navigation";
import { MealPlanner } from "@/components/meal-planner";
import { SiteFooter, SiteNav } from "@/components/site-nav";
import { currentActor } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { listPlans } from "@/lib/commerce/meals";
import { listOrders } from "@/lib/commerce/orders";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

export const metadata = { title: "Meals ahead" };

/** The request's time, read once on the server so the calendar and its "today" agree. */
const requestTime = () => Date.now();

export default async function Meals({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const actor = await currentActor();
  if (!actor) redirect("/login?next=/meals");
  const t = await getT();
  const [{ plans, runs }, orders, cartRows, { from }] = await Promise.all([
    listPlans(actor),
    listOrders(actor, 10),
    db.select().from(schema.cartItems).where(eq(schema.cartItems.userId, actor.id)),
    searchParams,
  ]);
  return (
    <>
      <SiteNav active="/meals" />
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
        <h1 className="display text-5xl font-extrabold">{t("meals")}</h1>
        <p className="mt-2 max-w-2xl text-ink-2">
          Book a meal for later, or repeat one every week. Each one is checked again when it&apos;s time to order: your diet and allergies as they are then, the restaurant
          open, your spend limits. An automatic meal only orders within the amount you allow; anything that changed waits for you instead.
        </p>
        <MealPlanner
          plans={plans}
          runs={runs}
          orders={orders.map((o) => ({ id: o.order_id, label: `${o.restaurant.name}: ${o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}`, total: o.total }))}
          hasCart={cartRows.length > 0}
          from={from}
          nowMs={requestTime()}
        />
      </main>
      <SiteFooter />
    </>
  );
}
