import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Actor } from "@/lib/commerce/users";
import { clockNow } from "@/lib/clock";
import { LOCALITIES, normaliseCity } from "@/lib/geo";

// ─── Time of day ─────────────────────────────────────────────────────────────

export function istNow(now = clockNow()) {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  return { hour: ist.getUTCHours(), minute: ist.getUTCMinutes(), label: ist.toISOString().slice(11, 16) };
}

export function mealSlot(hour: number): "breakfast" | "lunch" | "evening snacks" | "dinner" | "late night" {
  if (hour >= 6 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "evening snacks";
  if (hour >= 19 && hour < 23) return "dinner";
  return "late night";
}

// ─── Weather ─────────────────────────────────────────────────────────────────

export type Weather = { temperatureC: number; description: string; raining: boolean };
const weatherCache = new Map<string, { at: number; value: Weather | null }>();

const WMO: Record<number, string> = {
  0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "fog",
  51: "light drizzle", 53: "drizzle", 55: "heavy drizzle", 61: "light rain", 63: "rain", 65: "heavy rain",
  80: "rain showers", 81: "rain showers", 82: "heavy showers", 95: "thunderstorm", 96: "thunderstorm", 99: "thunderstorm",
};

/** Current weather for the city from Open-Meteo (no key; only city coordinates are sent). Cached 30 min; null on failure. */
export async function cityWeather(city: string): Promise<Weather | null> {
  const c = normaliseCity(city);
  if (!c || process.env.DISABLE_WEATHER === "1") return null;
  const hit = weatherCache.get(c);
  if (hit && Date.now() - hit.at < 30 * 60_000) return hit.value;
  const { lat, lng } = LOCALITIES[c][0];
  let value: Weather | null = null;
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,precipitation,weather_code&timezone=Asia%2FKolkata`,
      { signal: AbortSignal.timeout(2500) },
    );
    if (res.ok) {
      const j = (await res.json()) as { current?: { temperature_2m: number; precipitation: number; weather_code: number } };
      if (j.current) {
        value = {
          temperatureC: Math.round(j.current.temperature_2m),
          description: WMO[j.current.weather_code] ?? "fair",
          raining: j.current.precipitation > 0 || [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(j.current.weather_code),
        };
      }
    }
  } catch {
    value = null;
  }
  weatherCache.set(c, { at: Date.now(), value });
  return value;
}

/** A one-line food suggestion hint from time and weather, for the model to use only when asked for ideas. */
export function suggestionHint(slot: ReturnType<typeof mealSlot>, w: Weather | null): string {
  const parts: string[] = [];
  if (w?.raining) parts.push("it is raining: hot, comforting food (chai-time snacks, soups, biryani, pakoda-style street food) fits");
  else if (w && w.temperatureC >= 32) parts.push("it is hot: lighter, cooler food (salads, curd rice, desserts) fits");
  else if (w && w.temperatureC <= 18) parts.push("it is cool: warm, hearty food fits");
  const bySlot: Record<string, string> = {
    breakfast: "breakfast: South Indian tiffin (idli, dosa, upma) is popular",
    lunch: "lunch: thalis, biryani and rice meals are popular",
    "evening snacks": "evening: street food and chaat are popular",
    dinner: "dinner: North Indian, biryani and Chinese are popular",
    "late night": "late night: only some kitchens are still cooking; prefer restaurants with late_night_kitchen or serving_now_by_hours true, and say so",
  };
  parts.push(bySlot[slot]);
  return parts.join("; ");
}

// ─── Preference memory ───────────────────────────────────────────────────────

/** The person's most-ordered dishes, for "your usual from …?". */
export async function usualOrders(actor: Actor, limit = 3) {
  const rows = await db
    .select({ lines: schema.orders.lines, restaurantId: schema.orders.restaurantId, status: schema.orders.status, placedAt: schema.orders.placedAt })
    .from(schema.orders)
    .where(eq(schema.orders.userId, actor.id))
    .orderBy(desc(schema.orders.placedAt))
    .limit(30);
  if (rows.length === 0) return [];
  const names = new Map(
    (await db.select({ id: schema.restaurants.id, name: schema.restaurants.name }).from(schema.restaurants)).map((r) => [r.id, r.name]),
  );
  const counts = new Map<string, { dishId: string; name: string; restaurantId: string; restaurant: string; times: number; lastQty: number }>();
  for (const o of rows) {
    if (o.status === "CANCELLED") continue;
    for (const l of o.lines) {
      const c = counts.get(l.dishId) ?? { dishId: l.dishId, name: l.name, restaurantId: o.restaurantId, restaurant: names.get(o.restaurantId) ?? o.restaurantId, times: 0, lastQty: l.quantity };
      c.times += 1;
      counts.set(l.dishId, c);
    }
  }
  return [...counts.values()].sort((a, b) => b.times - a.times).slice(0, limit);
}
