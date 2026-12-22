import type { Address } from "@/db/schema";

export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

/**
 * Delivery localities per city. Coordinates are approximate neighbourhood centres; the
 * first entry per city is the "City Centre" used for eval users and new sign-ups, placed
 * at the centroid of that city's restaurants in the dataset.
 */
export const LOCALITIES: Record<City, { name: string; lat: number; lng: number }[]> = {
  Bengaluru: [
    { name: "City Centre", lat: 12.968, lng: 77.5871 },
    { name: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { name: "Indiranagar", lat: 12.9784, lng: 77.6408 },
    { name: "HSR Layout", lat: 12.9116, lng: 77.6474 },
    { name: "Malleshwaram", lat: 13.0035, lng: 77.5709 },
  ],
  Mumbai: [
    { name: "City Centre", lat: 19.059, lng: 72.8782 },
    { name: "Bandra West", lat: 19.0596, lng: 72.8295 },
    { name: "Andheri West", lat: 19.1364, lng: 72.8296 },
    { name: "Powai", lat: 19.1176, lng: 72.906 },
    { name: "Lower Parel", lat: 18.998, lng: 72.8302 },
  ],
  Delhi: [
    { name: "City Centre", lat: 28.6225, lng: 77.2146 },
    { name: "Connaught Place", lat: 28.6315, lng: 77.2167 },
    { name: "Hauz Khas", lat: 28.5494, lng: 77.2001 },
    { name: "Karol Bagh", lat: 28.6519, lng: 77.1909 },
    { name: "Lajpat Nagar", lat: 28.5677, lng: 77.2433 },
  ],
  Hyderabad: [
    { name: "City Centre", lat: 17.3892, lng: 78.4804 },
    { name: "Banjara Hills", lat: 17.4156, lng: 78.4347 },
    { name: "Jubilee Hills", lat: 17.4325, lng: 78.4073 },
    { name: "Secunderabad", lat: 17.4399, lng: 78.4983 },
    { name: "Charminar", lat: 17.3616, lng: 78.4747 },
  ],
  Chennai: [
    { name: "City Centre", lat: 13.0689, lng: 80.2747 },
    { name: "T. Nagar", lat: 13.0418, lng: 80.2341 },
    { name: "Adyar", lat: 13.0012, lng: 80.2565 },
    { name: "Anna Nagar", lat: 13.085, lng: 80.2101 },
    { name: "Mylapore", lat: 13.0368, lng: 80.2676 },
  ],
  Pune: [
    { name: "City Centre", lat: 18.5116, lng: 73.8745 },
    { name: "Koregaon Park", lat: 18.5362, lng: 73.894 },
    { name: "Kothrud", lat: 18.5074, lng: 73.8077 },
    { name: "Viman Nagar", lat: 18.5679, lng: 73.9143 },
    { name: "Shivajinagar", lat: 18.5308, lng: 73.8475 },
  ],
};

export function normaliseCity(input: string | undefined | null): City | null {
  if (!input) return null;
  const s = input.trim().toLowerCase();
  const aliases: Record<string, City> = {
    bangalore: "Bengaluru",
    bengaluru: "Bengaluru",
    blr: "Bengaluru",
    mumbai: "Mumbai",
    bombay: "Mumbai",
    delhi: "Delhi",
    "new delhi": "Delhi",
    hyderabad: "Hyderabad",
    chennai: "Chennai",
    madras: "Chennai",
    pune: "Pune",
  };
  return aliases[s] ?? null;
}

/** The locality as Twiggy knows it (case and spacing forgiven), or null if this city has no such locality. */
export function findLocality(city: City, locality: string) {
  const want = locality.trim().toLowerCase().replace(/\s+/g, " ");
  return LOCALITIES[city].find((l) => l.name.toLowerCase() === want) ?? null;
}

/** For APIs: a 400 body listing the valid localities, or null if the locality is fine (or not given). */
export function localityProblem(city: City, locality: string | undefined) {
  if (locality === undefined || findLocality(city, locality)) return null;
  return {
    error: "INVALID_LOCALITY",
    message: `Twiggy doesn't deliver to "${locality}" in ${city}. Pick one of: ${LOCALITIES[city].map((l) => l.name).join(", ")}.`,
    localities: LOCALITIES[city].map((l) => l.name),
  };
}

export function defaultAddress(city: City, locality?: string): Address {
  const loc = (locality ? findLocality(city, locality) : null) ?? LOCALITIES[city][0];
  return {
    label: "Home",
    line: `${loc.name}, ${city}`,
    locality: loc.name,
    city,
    lat: loc.lat,
    lng: loc.lng,
  };
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Average rider speed in city traffic, and fixed minutes for pickup and handover. */
export const RIDER_KMPH = 24;
export const HANDOVER_MINUTES = 4;
/** Roads are not straight lines: scale the crow-flies distance. */
export const ROAD_FACTOR = 1.25;

/** Minutes for a rider to go from the restaurant to the address. */
export function travelMinutes(from: { lat: number; lng: number }, to: { lat: number; lng: number }): number {
  const km = haversineKm(from, to) * ROAD_FACTOR;
  return Math.ceil((km / RIDER_KMPH) * 60) + HANDOVER_MINUTES;
}

/** Delivery ETA = prep time + distance-based travel time (the brief's definition). */
export function etaMinutes(prepMinutes: number, from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  return prepMinutes + travelMinutes(from, to);
}

export function distanceKm(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  return Math.round(haversineKm(from, to) * ROAD_FACTOR * 10) / 10;
}
