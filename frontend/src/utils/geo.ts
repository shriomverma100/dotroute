import type { Depot, RoutePlan } from "../types";

export interface GeoResult {
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
}

/** Real OpenStreetMap Nominatim address search (free, zero key required) */
export async function geocodeAddress(query: string): Promise<GeoResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Geocoding service unavailable");
  const data = (await res.json()) as { display_name: string; lat: string; lon: string }[];
  return data.map((d) => ({
    displayName: d.display_name,
    shortName: d.display_name.split(",").slice(0, 2).join(", ").trim(),
    lat: Number(Number(d.lat).toFixed(6)),
    lng: Number(Number(d.lon).toFixed(6)),
  }));
}

/** Real OSRM public driving route geometry fetcher (snaps waypoints to actual roads) */
const osrmCache = new Map<string, [number, number][]>();

export async function fetchOsrmRoadLine(
  points: { lat: number; lng: number }[]
): Promise<[number, number][] | null> {
  if (points.length < 2 || points.length > 24) return null;
  const coordsStr = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
  const cached = osrmCache.get(coordsStr);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordsStr}?overview=full&geometries=geojson`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      routes?: { geometry?: { coordinates?: [number, number][] } }[];
    };
    const raw = json.routes?.[0]?.geometry?.coordinates;
    if (!raw || raw.length < 2) return null;
    const latLngs: [number, number][] = raw.map(([lng, lat]) => [lat, lng]);
    osrmCache.set(coordsStr, latLngs);
    return latLngs;
  } catch {
    return null;
  }
}

/** Builds official Google Maps turn-by-turn directions URL for any optimized route */
export function buildGoogleMapsRouteUrl(route: RoutePlan, depots: Depot[]): string {
  const start = route.polyline[0] ?? depots[0];
  const end = route.polyline[route.polyline.length - 1] ?? start;
  if (!start || !end) return "https://www.google.com/maps";

  const origin = `${start.lat},${start.lng}`;
  const destination = `${end.lat},${end.lng}`;
  const waypoints = route.stops
    .slice(0, 9) // Google Maps URL supports up to 9 waypoints cleanly on mobile/web
    .map((s) => `${s.lat},${s.lng}`)
    .join("|");

  const params = new URLSearchParams({
    api: "1",
    origin,
    destination,
    travelmode: "driving",
  });
  if (waypoints) params.set("waypoints", waypoints);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.max(0, Math.min(1, a))));
}
