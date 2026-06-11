import { describe, expect, it } from "vitest";
import { distanceKm, openNow, withinRadius } from "../supabase/functions/_shared/geo.ts";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

describe("openNow", () => {
  it("treats unknown/empty hours as open (can't prune what we can't see)", () => {
    expect(openNow(null)).toBe(true);
    expect(openNow({})).toBe(true);
  });

  it("respects an explicitly-closed weekday", () => {
    const now = new Date();
    const closedToday = Object.fromEntries(DAYS.map((d) => [d, []]));
    expect(openNow(closedToday as any, now)).toBe(false);
  });

  it("is open inside the day's range", () => {
    const now = new Date();
    const today = DAYS[now.getDay()];
    const hours = { [today]: [["00:00", "23:59"]] };
    expect(openNow(hours as any, now)).toBe(true);
  });
});

describe("geo", () => {
  it("computes a sane great-circle distance", () => {
    // ~0.5km between two close lower-Manhattan points.
    const d = distanceKm(40.7195, -73.9988, 40.7042, -74.0123);
    expect(d).toBeGreaterThan(1);
    expect(d).toBeLessThan(3);
  });

  it("withinRadius can't prune when geo is missing", () => {
    expect(withinRadius(null, null, 40.7, -74.0, 1)).toBe(true);
    expect(withinRadius(40.7, -74.0, null, null, 1)).toBe(true);
  });

  it("withinRadius prunes far items", () => {
    expect(withinRadius(40.7, -74.0, 41.9, -87.6, 5)).toBe(false); // NYC → Chicago
  });
});
