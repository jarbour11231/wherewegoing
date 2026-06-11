// "Is this a recommendation?" classifier — pure, dependency-free, so it can be
// unit-tested from Node (vitest) AND imported by the Deno Edge Function.
//
// The Edge Function prefers the Haiku-class LLM (see classify/index.ts) and falls
// back to `classifyHeuristic` whenever no ANTHROPIC_API_KEY is configured, so the
// pipeline is always functional.

export type Label = "recommendation" | "query" | "logistics" | "chatter";
export type Category = "restaurant" | "movie" | "event" | "date_idea" | null;

export interface Classification {
  label: Label;
  category: Category;
  entity_candidates: string[];
  sentiment: number; // -1..1
  confidence: number; // 0..1
}

export type Route = "confirmed" | "review" | "discarded";

// Routing thresholds from the spec: >=0.80 auto-confirm, 0.50–0.79 review, <0.50 discard.
export function route(confidence: number): Route {
  if (confidence >= 0.8) return "confirmed";
  if (confidence >= 0.5) return "review";
  return "discarded";
}

const QUERY_RE = /\b(anyone know|any recs|recommend|where (can|should)|what'?s a good|suggestions?|know a good)\b|\?\s*$/i;
const LOGISTICS_RE = /\b(meet (at|@)|see you|let'?s meet|what time|i'?ll be there|on my way|running late|parking|directions?)\b/i;
const POSITIVE_RE = /\b(incredible|amazing|unreal|so good|love(d)?|the best|worth (it|the)|raved?|must (try|go|see)|go!?|fantastic|delicious|holds up)\b/i;
const RESTAURANT_RE = /\b(restaurant|spot|place to eat|thai|ramen|sushi|pizza|tacos?|brunch|dinner|cafe|coffee|bar|eat|food|menu)\b/i;
const MOVIE_RE = /\b(movie|film|streaming|watch|cinema|theater|theatre|screening)\b/i;
const EVENT_RE = /\b(popup|pop-?up|market|festival|concert|show|exhibit|this (friday|weekend|week)|tonight only|one night)\b/i;
const DATE_RE = /\b(date night|romantic|walk|sunset|rooftop|cozy)\b/i;
const IMPLICIT_RE = /\b(that place|the place we|where we went|that spot|last (week|time)|you know the one)\b/i;

// Try to pull a proper-noun-ish entity ("Lan Larb", "Saffron on State St").
function extractEntities(text: string): string[] {
  const out: string[] = [];
  // Capitalised multi-word names, optionally with "on/at <Street>".
  const nameRe = /\b([A-Z][a-zA-Z'’]+(?:\s+[A-Z][a-zA-Z'’]+){0,3})\b/g;
  let m: RegExpExecArray | null;
  while ((m = nameRe.exec(text)) !== null) {
    const cand = m[1].trim();
    // Skip sentence-initial filler and obvious non-names.
    if (/^(The|A|An|I|We|My|Anyone|Any|Meet|Let|Their|It|He|She|They)$/i.test(cand)) continue;
    if (cand.length < 3) continue;
    out.push(cand);
  }
  return [...new Set(out)].slice(0, 4);
}

function categorize(text: string): Category {
  if (MOVIE_RE.test(text)) return "movie";
  if (EVENT_RE.test(text)) return "event";
  if (DATE_RE.test(text)) return "date_idea";
  if (RESTAURANT_RE.test(text)) return "restaurant";
  return null;
}

export interface ClassifyContext {
  // A few surrounding messages, so a rec that answers an earlier question is caught.
  precededByQuery?: boolean;
}

export function classifyHeuristic(text: string, ctx: ClassifyContext = {}): Classification {
  const t = text.trim();

  // Logistics first — "meet at Frank's at 8" must not read as a restaurant rec.
  if (LOGISTICS_RE.test(t) && !POSITIVE_RE.test(t)) {
    return { label: "logistics", category: null, entity_candidates: [], sentiment: 0, confidence: 0.85 };
  }

  // Direct question with no endorsement → query.
  if (QUERY_RE.test(t) && !POSITIVE_RE.test(t)) {
    return { label: "query", category: categorize(t), entity_candidates: [], sentiment: 0, confidence: 0.82 };
  }

  const category = categorize(t);
  const entities = extractEntities(t);
  const positive = POSITIVE_RE.test(t);
  const implicit = IMPLICIT_RE.test(t);

  // Implicit entity ("that place we went") → low-confidence rec, routed to the
  // review queue (0.50–0.79) rather than guessed at or discarded.
  if (implicit && entities.length === 0) {
    return {
      label: "recommendation",
      category,
      entity_candidates: [],
      sentiment: positive ? 0.6 : 0.3,
      confidence: 0.55,
    };
  }

  // A named entity plus endorsement language (or an answer to a prior query) is a rec.
  if ((entities.length > 0 && (positive || category)) || (ctx.precededByQuery && entities.length > 0)) {
    let confidence = 0.55;
    if (positive) confidence += 0.2;
    if (category) confidence += 0.08;
    if (ctx.precededByQuery) confidence += 0.1;
    return {
      label: "recommendation",
      category,
      entity_candidates: entities,
      sentiment: positive ? 0.85 : 0.5,
      confidence: Math.min(0.97, confidence),
    };
  }

  // Everything else is chatter.
  return { label: "chatter", category: null, entity_candidates: [], sentiment: 0, confidence: 0.2 };
}
