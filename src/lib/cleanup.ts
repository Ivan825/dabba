import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/db";

/**
 * Keep the free Neon database small: throwaway users (eval tokens, guests, baselines) and
 * everything they own are removed after a few days; old guardrail logs and spent OAuth codes go too.
 * Demo accounts and real sign-ups are never touched.
 */
export async function cleanupThrowaways(days = 3) {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const users = await db
    .delete(schema.users)
    .where(and(eq(schema.users.isEval, true), lt(schema.users.createdAt, cutoff)))
    .returning({ id: schema.users.id });
  await db.delete(schema.guardrailEvents).where(lt(schema.guardrailEvents.at, new Date(Date.now() - 30 * 86_400_000)));
  await db.delete(schema.oauthCodes).where(lt(schema.oauthCodes.expiresAt, new Date(Date.now() - 86_400_000)));
  await db.delete(schema.mcpReplies).where(lt(schema.mcpReplies.createdAt, new Date(Date.now() - 10 * 60_000))); // uncollected elicitation answers
  await db.delete(schema.toolCalls).where(lt(schema.toolCalls.at, new Date(Date.now() - 7 * 86_400_000))); // activity feed keeps 7 days
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  await db.delete(schema.rateLimits).where(lt(schema.rateLimits.windowStart, new Date(Date.now() - 86_400_000))); // old rate-limit windows
  await db.delete(schema.webauthnChallenges).where(lt(schema.webauthnChallenges.expiresAt, new Date()));
  await db.delete(schema.confirmations).where(lt(schema.confirmations.expiresAt, cutoff)).catch(() => {}); // used ones are kept by orders' foreign key
  const demo = await resetDemoAccounts();
  return { users_removed: users.length, ...demo };
}

/** The public demo accounts (password printed in the README) are shared by everyone trying the site. */
const isDemo = (email: string) => email.endsWith("@twiggy.test");

/**
 * Shared demo accounts start clean for the next person: a cart idle for an hour is emptied, and
 * meal plans someone made on them are removed (an automatic plan would otherwise order for a
 * stranger). Past orders stay: they are part of the demo. Runs nightly, and on each demo sign-in.
 */
export async function resetDemoAccounts(onlyUserId?: string, idleMs = 60 * 60_000) {
  const demos = (await db.select({ id: schema.users.id, email: schema.users.email }).from(schema.users)).filter(
    (u) => isDemo(u.email) && (!onlyUserId || u.id === onlyUserId),
  );
  let carts = 0;
  let plans = 0;
  for (const u of demos) {
    const [cart] = await db.select().from(schema.carts).where(eq(schema.carts.userId, u.id));
    if (cart && cart.updatedAt.getTime() < Date.now() - idleMs) {
      await db.delete(schema.cartItems).where(eq(schema.cartItems.userId, u.id));
      await db.update(schema.carts).set({ restaurantId: null, constraints: {}, version: cart.version + 1, updatedAt: new Date() }).where(eq(schema.carts.userId, u.id));
      carts++;
    }
    plans += (await db.delete(schema.mealPlans).where(eq(schema.mealPlans.userId, u.id)).returning({ id: schema.mealPlans.id })).length;
  }
  return { demo_carts_reset: carts, demo_meal_plans_removed: plans };
}
