// Thin Anthropic Messages API helper for Edge Functions (Deno, raw fetch — no SDK).
// Models per the build spec:
//   - claude-haiku-4-5  → high-volume message classification
//   - claude-sonnet-4-6 → entity extraction, OCR vision, recommendation reasoning + `why`
//
// The API key lives only here, server-side. `hasAnthropic()` lets callers fall back
// to deterministic heuristics when no key is configured, so the loop stays demoable.

export const HAIKU = "claude-haiku-4-5";
export const SONNET = "claude-sonnet-4-6";

const API_URL = "https://api.anthropic.com/v1/messages";
const VERSION = "2023-06-01";

export function hasAnthropic(): boolean {
  return !!Deno.env.get("ANTHROPIC_API_KEY");
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

export interface MessageInput {
  model: string;
  system?: string;
  content: string | ContentBlock[];
  maxTokens?: number;
}

// Returns the concatenated text of the assistant response.
export async function callAnthropic(input: MessageInput): Promise<string> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not configured");

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": VERSION,
    },
    body: JSON.stringify({
      model: input.model,
      max_tokens: input.maxTokens ?? 1024,
      system: input.system,
      messages: [{ role: "user", content: input.content }],
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Anthropic ${res.status}: ${body.slice(0, 400)}`);
  }

  const data = await res.json();
  if (data.stop_reason === "refusal") throw new Error("Anthropic refused the request");
  return (data.content ?? [])
    .filter((b: { type: string }) => b.type === "text")
    .map((b: { text: string }) => b.text)
    .join("");
}

// Convenience: ask for JSON and parse it defensively (tolerates code fences / prose).
export async function callAnthropicJSON<T>(input: MessageInput): Promise<T> {
  const text = await callAnthropic(input);
  return parseJSON<T>(text);
}

export function parseJSON<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  // Grab the first balanced-looking object or array if there's surrounding prose.
  const start = candidate.search(/[[{]/);
  const slice = start >= 0 ? candidate.slice(start) : candidate;
  try {
    return JSON.parse(slice) as T;
  } catch {
    // Last resort: trim to the last closing brace/bracket.
    const end = Math.max(slice.lastIndexOf("}"), slice.lastIndexOf("]"));
    if (end > 0) return JSON.parse(slice.slice(0, end + 1)) as T;
    throw new Error(`Could not parse JSON from model output: ${text.slice(0, 200)}`);
  }
}
