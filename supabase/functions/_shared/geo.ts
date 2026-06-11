// Deterministic, dependency-free helpers for the in-code hard filters and scoring.
// Kept separate from any LLM call so the engine stays debuggable and testable.

export type HoursJson = Record<string, [string, string][]>; // weekday -> [["HH:MM","HH:MM"]]

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

// Is the item open at `now`? Unknown/empty hours → treated as OPEN (we don't have
// enough signal to prune; better to surface than to hide). A present-but-closed
// weekday → closed.
export function openNow(hours: HoursJson | null | undefined, now = new Date()): boolean {
  if (!hours || Object.keys(hours).length === 0) return true;
  const day = DAYS[now.getDay()];
  const ranges = hours[day];
  if (ranges === undefined) return true; // weekday not specified → unknown → open
  if (ranges.length === 0) return false; // explicitly closed today
  const mins = now.getHours() * 60 + now.getMinutes();
  return ranges.some(([o, c]) => {
    const open = minutesOfDay(o);
    let close = minutesOfDay(c);
    if (close <= open) close += 24 * 60; // past-midnight close
    const adjusted = mins < open ? mins + 24 * 60 : mins;
    return adjusted >= open && adjusted <= close;
  });
}

// Great-circle distance in kilometres.
export function distanceKm(
  lat1: number, lng1: number, lat2: number, lng2: number,
): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Walkable ≈ within ~1.6km; otherwise within the requested radius.
export function withinRadius(
  itemLat: number | null, itemLng: number | null,
  userLat: number | null, userLng: number | null,
  radiusKm: number,
): boolean {
  if (itemLat == null || itemLng == null) return true; // no geo → can't prune
  if (userLat == null || userLng == null) return true; // no user loc → can't prune
  return distanceKm(itemLat, itemLng, userLat, userLng) <= radiusKm;
}
