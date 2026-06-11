// Batched classification: prefers the Haiku-class model with thread context, falls
// back to the deterministic heuristic when no API key is configured. Used by the
// `classify` endpoint and by `whatsapp-parse` (which then persists captures).
import { callAnthropicJSON, HAIKU, hasAnthropic } from "./anthropic.ts";
import { classifyHeuristic, type Classification } from "./classifier.ts";

export interface ClassifyItem {
  text: string;
  context?: string[]; // surrounding messages for thread awareness
  precededByQuery?: boolean;
}

const SYSTEM = `You classify chat messages for a personal recommendations vault.
For EACH message decide if it is a real recommendation worth saving.

Labels:
- "recommendation": names a place/title/event with an endorsement or suggestion ("the new place on State St is incredible, go").
- "query": someone ASKING for ideas ("anyone know a good Thai spot?"). NOT a rec.
- "logistics": coordinating ("meet at Frank's at 8"). NOT a rec.
- "chatter": everything else. Discard.

Rules:
- Use the provided thread context: a rec can be the ANSWER to a question a few messages earlier.
- Implicit entities ("that place we went last week") → label "recommendation" but LOW confidence (route to review); do NOT invent a name.
- Categories: restaurant | movie | event | date_idea | null.
- entity_candidates: array of literal names mentioned ([] if none — never guess).
- sentiment: -1..1. confidence: 0..1.

Return ONLY a JSON array, one object per input message, in order:
[{ "label": ..., "category": ..., "entity_candidates": [...], "sentiment": 0.0, "confidence": 0.0 }]`;

export async function classifyMessages(items: ClassifyItem[]): Promise<Classification[]> {
  if (items.length === 0) return [];

  if (!hasAnthropic()) {
    return items.map((it) =>
      classifyHeuristic(it.text, { precededByQuery: it.precededByQuery })
    );
  }

  const numbered = items
    .map((it, i) => {
      const ctx = it.context?.length ? `\n  context: ${JSON.stringify(it.context)}` : "";
      return `#${i}: ${JSON.stringify(it.text)}${ctx}`;
    })
    .join("\n");

  try {
    const result = await callAnthropicJSON<Classification[]>({
      model: HAIKU,
      system: SYSTEM,
      content: `Classify these ${items.length} messages:\n${numbered}`,
      maxTokens: 2048,
    });
    // Defensive: ensure shape + length; pad/repair with heuristic if the model drifts.
    return items.map((it, i) => {
      const r = result?.[i];
      if (r && typeof r.confidence === "number" && r.label) {
        return {
          label: r.label,
          category: r.category ?? null,
          entity_candidates: Array.isArray(r.entity_candidates) ? r.entity_candidates : [],
          sentiment: typeof r.sentiment === "number" ? r.sentiment : 0,
          confidence: r.confidence,
        };
      }
      return classifyHeuristic(it.text, { precededByQuery: it.precededByQuery });
    });
  } catch (_) {
    return items.map((it) =>
      classifyHeuristic(it.text, { precededByQuery: it.precededByQuery })
    );
  }
}
