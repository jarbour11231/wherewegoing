import { describe, expect, it } from "vitest";
import {
  buildPortfolio, hardFilter, recommend, scoreItem,
  type EngineItem, type Intent, type RecContext,
} from "../supabase/functions/_shared/engine.ts";

const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const allOpen = Object.fromEntries(DAYS.map((d) => [d, [["00:00", "23:59"]]]));
const allClosed = Object.fromEntries(DAYS.map((d) => [d, []]));

function item(overrides: Partial<EngineItem>): EngineItem {
  return {
    id: Math.random().toString(36).slice(2),
    category: "restaurant",
    name: "Test",
    lat: null, lng: null, price_tier: 2,
    hours_json: allOpen as any, expires_at: null, visited: false,
    endorsement_count: 1, sentiment_avg: 0.5,
    best_source_type: "whatsapp_group", last_endorsed: new Date().toISOString(),
    ...overrides,
  };
}

const intent: Intent = {
  categories: ["restaurant", "movie", "event", "date_idea"],
  budget: 4, company: "any", mood: "", novelty: null, radius_km: 8,
};
const ctx: RecContext = { now: new Date(), user_lat: null, user_lng: null };

describe("hard filters (eligibility)", () => {
  it("prunes the wrong category", () => {
    const items = [item({ category: "movie" })];
    expect(hardFilter(items, { ...intent, categories: ["restaurant"] }, ctx)).toHaveLength(0);
  });

  it("prunes closed-now items but keeps open ones", () => {
    const open = item({ hours_json: allOpen as any });
    const closed = item({ hours_json: allClosed as any });
    const kept = hardFilter([open, closed], intent, ctx);
    expect(kept).toHaveLength(1);
    expect(kept[0].id).toBe(open.id);
  });

  it("prunes over-budget and expired items", () => {
    const pricey = item({ price_tier: 4 });
    const expired = item({ expires_at: new Date(Date.now() - 1000).toISOString() });
    expect(hardFilter([pricey], { ...intent, budget: 2 }, ctx)).toHaveLength(0);
    expect(hardFilter([expired], intent, ctx)).toHaveLength(0);
  });

  it("keeps items with unknown hours/geo (can't prune what we can't see)", () => {
    const unknown = item({ hours_json: null, lat: null, lng: null });
    expect(hardFilter([unknown], intent, ctx)).toHaveLength(1);
  });
});

describe("scoring", () => {
  it("more endorsements → higher trust", () => {
    const few = scoreItem(item({ endorsement_count: 1 }), intent, ctx, 0.5);
    const many = scoreItem(item({ endorsement_count: 5 }), intent, ctx, 0.5);
    expect(many.trust).toBeGreaterThan(few.trust);
  });

  it("in-person provenance outranks social for trust", () => {
    const inPerson = scoreItem(item({ best_source_type: "in_person" }), intent, ctx, 0.5);
    const tiktok = scoreItem(item({ best_source_type: "tiktok" }), intent, ctx, 0.5);
    expect(inPerson.trust).toBeGreaterThan(tiktok.trust);
  });

  it("novelty rewards unvisited only", () => {
    const fresh = scoreItem(item({ visited: false }), { ...intent, novelty: 1 }, ctx, 0.5);
    const been = scoreItem(item({ visited: true }), { ...intent, novelty: 1 }, ctx, 0.5);
    expect(fresh.novelty).toBeGreaterThan(been.novelty);
  });
});

describe("portfolio of 3", () => {
  it("returns 3 distinct picks across slots when variety exists", () => {
    const items = [
      item({ visited: true, endorsement_count: 4, best_source_type: "in_person" }), // safe
      item({ visited: false, endorsement_count: 3 }),                                // novel
      item({ visited: false, endorsement_count: 1, category: "event" }),             // wildcard
      item({ visited: false, endorsement_count: 1 }),
    ];
    const p = recommend(items, intent, ctx, 0.5);
    expect(p.picks).toHaveLength(3);
    const ids = new Set(p.picks.map((x) => x.item.id));
    expect(ids.size).toBe(3);
    expect(p.picks.map((x) => x.slot)).toEqual(["safe", "novel", "wildcard"]);
    expect(p.thin).toBe(false);
  });

  it("is honest when thin (fewer than 3 eligible)", () => {
    const p = buildPortfolio([scoreItem(item({}), intent, ctx, 0.5)]);
    expect(p.picks).toHaveLength(1);
    expect(p.thin).toBe(true);
  });
});
