// recommend — the core recall loop. Parse intent (Sonnet) → hard-filter + score in
// code → portfolio of 3 → write a one-line `why` per pick (Sonnet) from the actual
// signals. Pool-only; honest when thin. Never pads with web results.
//   POST { query?, mode?: "ask"|"tonight", exclude_ids?: [] }
//   → { cards: [{ item, slot, why }], note, eligible, thin }
import { json, preflight } from "../_shared/cors.ts";
import { requireUser, userClient } from "../_shared/supabase.ts";
import { callAnthropic, callAnthropicJSON, hasAnthropic, SONNET } from "../_shared/anthropic.ts";
import {
  recommend, SOURCE_WEIGHT, type Category, type EngineItem, type Intent, type Scored,
} from "../_shared/engine.ts";
import { logEvent } from "../_shared/log.ts";

const ALL_CATEGORIES: Category[] = ["restaurant", "movie", "event", "date_idea"];

function heuristicIntent(query: string): Intent {
  const q = query.toLowerCase();
  const categories: Category[] = [];
  if (/\b(eat|food|restaurant|dinner|lunch|brunch|thai|sushi|ramen)\b/.test(q)) categories.push("restaurant");
  if (/\b(movie|film|watch|cinema)\b/.test(q)) categories.push("movie");
  if (/\b(event|show|concert|market|festival|popup)\b/.test(q)) categories.push("event");
  if (/\b(date|romantic|walk|activity|idea)\b/.test(q)) categories.push("date_idea");
  return {
    categories: categories.length ? categories : ALL_CATEGORIES,
    budget: /\b(cheap|budget|not too pricey|affordable)\b/.test(q) ? 2 : 4,
    company: /\bdate\b/.test(q) ? "date" : /\bfriends?\b/.test(q) ? "friends"
      : /\bsolo|alone\b/.test(q) ? "solo" : /\bfamily|kids\b/.test(q) ? "family" : "any",
    mood: q,
    novelty: /\b(new|something different|never been|surprise)\b/.test(q) ? 0.85
      : /\b(usual|favorite|reliable)\b/.test(q) ? 0.15 : null,
    radius_km: /\b(walk|walkable|nearby|close)\b/.test(q) ? 1.6 : 8,
  };
}

async function parseIntent(query: string): Promise<Intent> {
  if (!query) {
    return { categories: ALL_CATEGORIES, budget: 4, company: "any", mood: "", novelty: null, radius_km: 8 };
  }
  if (!hasAnthropic()) return heuristicIntent(query);
  try {
    const intent = await callAnthropicJSON<Intent>({
      model: SONNET,
      system:
        `Parse a "what should I do?" request into JSON intent. Return ONLY:
{ "categories": ["restaurant"|"movie"|"event"|"date_idea"],  // [] means all
  "budget": 1-4,                 // max price tier; 4 = no limit
  "company": "date"|"friends"|"solo"|"family"|"any",
  "mood": "short phrase",
  "novelty": 0..1 or null,       // higher = wants something new; null = no preference
  "radius_km": number }          // walkable ~1.6, default ~8`,
      content: query,
      maxTokens: 300,
    });
    return {
      categories: intent.categories?.length ? intent.categories : ALL_CATEGORIES,
      budget: intent.budget ?? 4,
      company: intent.company ?? "any",
      mood: intent.mood ?? query,
      novelty: intent.novelty ?? null,
      radius_km: intent.radius_km ?? 8,
    };
  } catch (_) {
    return heuristicIntent(query);
  }
}

async function writeWhys(
  picks: Array<{ item: Scored; slot: string }>, query: string,
): Promise<string[]> {
  const fallback = picks.map(({ item }) => {
    const top = item.signals.slice(0, 2).join(", ");
    return top ? `${capitalize(top)}.` : `From your saved ${item.category.replace("_", " ")}s.`;
  });
  if (!hasAnthropic() || picks.length === 0) return fallback;

  try {
    const lines = picks.map(({ item, slot }, i) =>
      `#${i} (${slot}) ${item.name} [${item.category}] — signals: ${item.signals.join("; ")}`
    ).join("\n");
    const text = await callAnthropic({
      model: SONNET,
      system:
        `For each saved option, write ONE short, specific reason it fits — drawn ONLY from the listed signals.
Warm, concrete, no hype, max ~14 words. This is what makes it beat a generic Google result.
Return ONLY a JSON array of strings, one per option, in order.`,
      content: `Request: ${JSON.stringify(query || "what should I do tonight?")}\nOptions:\n${lines}`,
      maxTokens: 400,
    });
    const parsed = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    return picks.map((_, i) => (typeof parsed[i] === "string" ? parsed[i] : fallback[i]));
  } catch (_) {
    return fallback;
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  try {
    const client = userClient(req);
    const userId = await requireUser(client);
    const { query = "", mode = "ask", exclude_ids = [] } = await req.json().catch(() => ({}));

    const { data: profile } = await client
      .from("profiles").select("home_lat, home_lng, novelty_pref").eq("id", userId).maybeSingle();

    // Load pool with endorsements (+ source type) and compute aggregates in code.
    const { data: rows } = await client
      .from("items")
      .select("*, endorsements(sentiment, endorsed_at, sources(type))")
      .eq("user_id", userId);

    const items: EngineItem[] = (rows ?? [])
      .filter((r: any) => !exclude_ids.includes(r.id))
      .map((r: any) => {
        const ends = r.endorsements ?? [];
        const sentiments = ends.map((e: any) => e.sentiment).filter((s: any) => s != null);
        const sourceTypes = ends.map((e: any) => e.sources?.type).filter(Boolean);
        const best = sourceTypes.sort(
          (a: string, b: string) => (SOURCE_WEIGHT[b] ?? 0) - (SOURCE_WEIGHT[a] ?? 0),
        )[0] ?? "manual";
        const lastEndorsed = ends
          .map((e: any) => e.endorsed_at).filter(Boolean).sort().slice(-1)[0] ?? r.created_at;
        return {
          id: r.id, category: r.category, name: r.name, lat: r.lat, lng: r.lng,
          price_tier: r.price_tier, hours_json: r.hours_json, expires_at: r.expires_at,
          visited: r.visited,
          endorsement_count: ends.length,
          sentiment_avg: sentiments.length
            ? sentiments.reduce((a: number, b: number) => a + b, 0) / sentiments.length : 0,
          best_source_type: best, last_endorsed: lastEndorsed,
        };
      });

    const intent = await parseIntent(mode === "tonight" ? "" : query);
    const ctx = {
      now: new Date(),
      user_lat: profile?.home_lat ?? null,
      user_lng: profile?.home_lng ?? null,
    };

    const portfolio = recommend(items, intent, ctx, profile?.novelty_pref ?? 0.5);
    const whys = await writeWhys(portfolio.picks, query);

    const cards = portfolio.picks.map((p, i) => ({
      slot: p.slot,
      why: whys[i],
      item: {
        id: p.item.id, name: p.item.name, category: p.item.category,
        address: (rows ?? []).find((r: any) => r.id === p.item.id)?.address ?? null,
        link: (rows ?? []).find((r: any) => r.id === p.item.id)?.link ?? null,
        image_url: (rows ?? []).find((r: any) => r.id === p.item.id)?.image_url ?? null,
        price_tier: p.item.price_tier,
        endorsement_count: p.item.endorsement_count,
        visited: p.item.visited,
      },
    }));

    // Honest when thin — say so rather than padding.
    let note: string | null = null;
    if (portfolio.eligible === 0) {
      note = "Nothing saved matches this yet. Add a few spots, or ask me to look wider.";
    } else if (portfolio.thin) {
      note = `Only ${portfolio.eligible} saved ${portfolio.eligible === 1 ? "spot" : "spots"} match — here ${portfolio.eligible === 1 ? "it is" : "they are"}. Want me to look wider?`;
    }

    await logEvent(client, userId, "recall_query", { query, mode, eligible: portfolio.eligible });
    await logEvent(client, userId, "recommendation_shown", {
      item_ids: cards.map((c) => c.item.id), slots: cards.map((c) => c.slot),
    });

    return json({ cards, note, eligible: portfolio.eligible, thin: portfolio.thin, intent });
  } catch (err) {
    if (err instanceof Response) return err;
    return json({ error: String(err) }, 500);
  }
});
