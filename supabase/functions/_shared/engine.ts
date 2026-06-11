// Recommendation engine — explicit, deterministic, debuggable. No LLM here: the
// model only parses intent (upstream) and writes the `why` (downstream). Filtering,
// scoring, and portfolio selection all happen in code so they can be unit-tested.
import { openNow, withinRadius, type HoursJson } from "./geo.ts";

export type Category = "restaurant" | "movie" | "event" | "date_idea";

export interface EngineItem {
  id: string;
  category: Category;
  name: string;
  lat: number | null;
  lng: number | null;
  price_tier: number | null;
  hours_json: HoursJson | null;
  expires_at: string | null;
  visited: boolean;
  endorsement_count: number;
  sentiment_avg: number;       // mean endorsement sentiment, -1..1
  best_source_type: string;    // strongest provenance, e.g. "in_person"
  last_endorsed: string | null;
}

export interface Intent {
  categories: Category[];
  budget: number;              // max price_tier 1..4
  company: "date" | "friends" | "solo" | "family" | "any";
  mood: string;
  novelty: number | null;      // 0..1, overrides profile default when present
  radius_km: number;
}

export interface RecContext {
  now: Date;
  user_lat: number | null;
  user_lng: number | null;
}

// Scoring weights — tweak here, everything stays inspectable.
const W = {
  time: 1.0, weather: 0.4, company: 0.8, mood: 0.8,
  count: 1.2, source: 1.0, recency: 0.6, novelty: 1.5,
};

// in_person > friend (whatsapp) > newsletter > social. Manual = your own deliberate save.
export const SOURCE_WEIGHT: Record<string, number> = {
  in_person: 1.0, manual: 0.85, whatsapp_group: 0.7, newsletter: 0.5,
  link: 0.45, screenshot: 0.4, instagram: 0.35, tiktok: 0.35,
};

function timeFit(category: Category, now: Date): number {
  const h = now.getHours();
  const evening = h >= 17 && h <= 23;
  const midday = h >= 11 && h < 15;
  switch (category) {
    case "movie": return evening ? 1 : h >= 14 ? 0.6 : 0.3;
    case "event": return evening ? 1 : 0.5;
    case "date_idea": return evening ? 1 : 0.6;
    case "restaurant": return evening ? 1 : midday ? 0.8 : 0.4;
  }
}

function companyFit(category: Category, company: Intent["company"]): number {
  if (company === "any") return 0.6;
  const table: Record<Intent["company"], Partial<Record<Category, number>>> = {
    date: { date_idea: 1, restaurant: 0.9, movie: 0.7, event: 0.6 },
    friends: { restaurant: 0.9, event: 1, movie: 0.7, date_idea: 0.4 },
    solo: { movie: 0.9, restaurant: 0.6, event: 0.6, date_idea: 0.3 },
    family: { restaurant: 0.9, event: 0.8, movie: 0.7, date_idea: 0.4 },
    any: {},
  };
  return table[company][category] ?? 0.5;
}

function moodFit(name: string, category: Category, mood: string): number {
  if (!mood) return 0.5;
  const m = mood.toLowerCase();
  const hay = `${name} ${category}`.toLowerCase();
  let score = 0.5;
  if (/\b(cozy|chill|low key|relaxed|quiet)\b/.test(m) && /date_idea|cafe|walk/.test(hay)) score += 0.3;
  if (/\b(fun|lively|loud|party|celebrate)\b/.test(m) && /event|bar|restaurant/.test(hay)) score += 0.3;
  if (/\b(romantic)\b/.test(m) && /date_idea|restaurant/.test(hay)) score += 0.3;
  if (/\b(new|something different|adventurous|surprise)\b/.test(m)) score += 0.1;
  return Math.min(1, score);
}

function recency(lastEndorsed: string | null, now: Date): number {
  if (!lastEndorsed) return 0.3;
  const days = (now.getTime() - new Date(lastEndorsed).getTime()) / 86_400_000;
  return Math.exp(-days / 180); // ~half-life of half a year
}

export interface Scored extends EngineItem {
  context: number;
  trust: number;
  novelty: number;
  score: number;
  signals: string[]; // human-readable signals that fed the score → seeds the `why`
}

// 1) HARD FILTERS — prune the impossible, in code.
export function hardFilter(items: EngineItem[], intent: Intent, ctx: RecContext): EngineItem[] {
  return items.filter((c) => {
    if (!intent.categories.includes(c.category)) return false;
    if (!openNow(c.hours_json, ctx.now)) return false;
    if (!withinRadius(c.lat, c.lng, ctx.user_lat, ctx.user_lng, intent.radius_km)) return false;
    if (c.price_tier != null && c.price_tier > intent.budget) return false;
    if (c.expires_at && new Date(c.expires_at).getTime() <= ctx.now.getTime()) return false;
    return true;
  });
}

// 2) SCORE survivors, deterministically.
export function scoreItem(
  c: EngineItem, intent: Intent, ctx: RecContext, noveltyPref: number,
): Scored {
  const signals: string[] = [];

  const tFit = timeFit(c.category, ctx.now);
  const coFit = companyFit(c.category, intent.company);
  const mFit = moodFit(c.name, c.category, intent.mood);
  const context = W.time * tFit + W.weather * 0.5 + W.company * coFit + W.mood * mFit;

  const sourceW = SOURCE_WEIGHT[c.best_source_type] ?? 0.4;
  const rec = recency(c.last_endorsed, ctx.now);
  const trust = W.count * Math.log(1 + c.endorsement_count) + W.source * sourceW + W.recency * rec;

  const noveltyPrefUsed = intent.novelty ?? noveltyPref;
  const novelty = W.novelty * noveltyPrefUsed * (c.visited ? 0 : 1);

  if (c.endorsement_count > 1) signals.push(`${c.endorsement_count} people recommended it`);
  else if (c.endorsement_count === 1) signals.push(`recommended by your ${c.best_source_type.replace("_", " ")}`);
  if (c.best_source_type === "in_person") signals.push("an in-person rec");
  if (!c.visited) signals.push("you've never been");
  else signals.push("a reliable favorite you've been to");
  if (tFit >= 1) signals.push("a good fit for the time of day");
  if (c.sentiment_avg >= 0.7) signals.push("people raved about it");

  return { ...c, context, trust, novelty, score: context + trust + novelty, signals };
}

// 3) PORTFOLIO OF 3 — one safe favorite, one novel-but-trusted, one wildcard.
export interface Portfolio {
  picks: Array<{ item: Scored; slot: "safe" | "novel" | "wildcard" }>;
  eligible: number;
  thin: boolean;
}

export function buildPortfolio(scored: Scored[]): Portfolio {
  const byTrust = [...scored].sort((a, b) => b.trust - a.trust);
  const byContext = [...scored].sort((a, b) => b.context - a.context);
  const taken = new Set<string>();
  const picks: Portfolio["picks"] = [];

  const take = (item: Scored | undefined, slot: "safe" | "novel" | "wildcard") => {
    if (item && !taken.has(item.id)) {
      taken.add(item.id);
      picks.push({ item, slot });
    }
  };

  // Safe favorite: highest trust among visited; else highest trust overall.
  take(byTrust.find((i) => i.visited) ?? byTrust[0], "safe");
  // Novel-but-trusted: highest trust among unvisited not already taken.
  take(byTrust.find((i) => !i.visited && !taken.has(i.id)), "novel");
  // Wildcard: highest context fit not already taken (the surprising option).
  take(byContext.find((i) => !taken.has(i.id)), "wildcard");

  // Backfill any empty slots from the best remaining by overall score.
  if (picks.length < 3) {
    for (const i of [...scored].sort((a, b) => b.score - a.score)) {
      if (picks.length >= 3) break;
      take(i, "wildcard");
    }
  }

  return { picks, eligible: scored.length, thin: scored.length < 3 };
}

export function recommend(
  items: EngineItem[], intent: Intent, ctx: RecContext, noveltyPref: number,
): Portfolio {
  const eligible = hardFilter(items, intent, ctx);
  const scored = eligible.map((c) => scoreItem(c, intent, ctx, noveltyPref));
  return buildPortfolio(scored);
}
