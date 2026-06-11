// Enrichment providers: resolve a captured name to a real Place (Google Places)
// or Movie (TMDB), normalized to our `items` columns. Each returns null when the
// relevant key is absent or nothing matches — the caller then stores a text-only item.
import type { HoursJson } from "./geo.ts";

export interface ResolvedItem {
  name: string;
  canonical_ref: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  price_tier: number | null;
  hours_json: HoursJson | null;
  link: string | null;
  image_url: string | null;
}

const PLACES_PRICE: Record<string, number> = {
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function pad(n: number): string {
  return n.toString().padStart(2, "0");
}

// Google Places "periods" → our { weekday: [["HH:MM","HH:MM"]] }.
function mapHours(opening: any): HoursJson | null {
  const periods = opening?.periods;
  if (!Array.isArray(periods) || periods.length === 0) return null;
  const out: HoursJson = {};
  for (const p of periods) {
    if (p.open?.day == null) continue;
    const day = DAYS[p.open.day];
    const open = `${pad(p.open.hour ?? 0)}:${pad(p.open.minute ?? 0)}`;
    const close = p.close
      ? `${pad(p.close.hour ?? 0)}:${pad(p.close.minute ?? 0)}`
      : "23:59";
    (out[day] ??= []).push([open, close]);
  }
  return Object.keys(out).length ? out : null;
}

export async function resolvePlace(
  query: string,
  near?: { lat: number; lng: number } | null,
): Promise<ResolvedItem | null> {
  const key = Deno.env.get("GOOGLE_PLACES_API_KEY");
  if (!key) return null;

  const body: Record<string, unknown> = { textQuery: query, maxResultCount: 1 };
  if (near) {
    body.locationBias = {
      circle: { center: { latitude: near.lat, longitude: near.lng }, radius: 20000 },
    };
  }

  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.location,places.priceLevel,places.regularOpeningHours,places.websiteUri,places.googleMapsUri,places.photos",
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const place = data.places?.[0];
    if (!place) return null;

    let image_url: string | null = null;
    const photo = place.photos?.[0]?.name;
    if (photo) {
      image_url = `https://places.googleapis.com/v1/${photo}/media?maxWidthPx=600&key=${key}`;
    }

    return {
      name: place.displayName?.text ?? query,
      canonical_ref: place.id ? `place_${place.id}` : null,
      address: place.formattedAddress ?? null,
      lat: place.location?.latitude ?? null,
      lng: place.location?.longitude ?? null,
      price_tier: place.priceLevel ? PLACES_PRICE[place.priceLevel] ?? null : null,
      hours_json: mapHours(place.regularOpeningHours),
      link: place.websiteUri ?? place.googleMapsUri ?? null,
      image_url,
    };
  } catch (_) {
    return null;
  }
}

export async function resolveMovie(query: string): Promise<ResolvedItem | null> {
  const key = Deno.env.get("TMDB_API_KEY");
  if (!key) return null;
  try {
    const url = `https://api.themoviedb.org/3/search/movie?api_key=${key}&query=${encodeURIComponent(query)}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const movie = data.results?.[0];
    if (!movie) return null;
    return {
      name: movie.title ?? query,
      canonical_ref: `tmdb_${movie.id}`,
      address: null,
      lat: null,
      lng: null,
      price_tier: null,
      hours_json: null,
      link: `https://www.themoviedb.org/movie/${movie.id}`,
      image_url: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
    };
  } catch (_) {
    return null;
  }
}
