// ocr — screenshot → entity. The client uploads an image to the `screenshots`
// bucket, then calls this with its path. We send the image to the Sonnet-class
// vision model, extract the candidate entity, and persist a capture routed by
// confidence (review queue for anything uncertain).
//   POST { image_path: "<user_id>/<file>", raw_url? }
//   → { capture }
import { encodeBase64 } from "jsr:@std/encoding/base64";
import { json, preflight } from "../_shared/cors.ts";
import { requireUser, userClient } from "../_shared/supabase.ts";
import { callAnthropicJSON, hasAnthropic, SONNET } from "../_shared/anthropic.ts";
import { route, type Category, type Label } from "../_shared/classifier.ts";
import { logEvent } from "../_shared/log.ts";

interface OcrResult {
  label: Label;
  category: Category;
  entity_candidates: string[];
  sentiment: number;
  confidence: number;
  ocr_text: string;
}

const SYSTEM = `You read a screenshot a user saved because it contains a place/movie/event recommendation
(a Reel caption, a map pin, a review, a text thread). Transcribe the relevant text, then identify
the single best entity to save. Return ONLY JSON:
{ "label": "recommendation"|"query"|"logistics"|"chatter",
  "category": "restaurant"|"movie"|"event"|"date_idea"|null,
  "entity_candidates": ["..."],   // literal names only, [] if unclear — never guess
  "sentiment": -1..1, "confidence": 0..1,
  "ocr_text": "the transcribed text" }`;

const MEDIA_BY_EXT: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
};

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  try {
    const client = userClient(req);
    const userId = await requireUser(client);
    const { image_path, raw_url } = await req.json();
    if (!image_path) return json({ error: "image_path required" }, 400);

    const { data: source } = await client
      .from("sources")
      .insert({ user_id: userId, type: "screenshot", name: "Screenshot import" })
      .select("id")
      .single();

    let result: OcrResult;
    if (hasAnthropic()) {
      const { data: file, error } = await client.storage.from("screenshots").download(image_path);
      if (error || !file) return json({ error: "could not read screenshot" }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      const ext = image_path.split(".").pop()?.toLowerCase() ?? "png";
      const mediaType = MEDIA_BY_EXT[ext] ?? "image/png";

      result = await callAnthropicJSON<OcrResult>({
        model: SONNET,
        system: SYSTEM,
        maxTokens: 1024,
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: encodeBase64(bytes) } },
          { type: "text", text: "Extract the recommendation from this screenshot." },
        ],
      });
    } else {
      // No key → land it in the review queue for the human to resolve.
      result = {
        label: "recommendation", category: null, entity_candidates: [],
        sentiment: 0, confidence: 0.5, ocr_text: "",
      };
    }

    const r = route(result.confidence);
    const status = r === "confirmed" ? "confirmed" : "pending";
    const { data: capture } = await client
      .from("captures")
      .insert({
        user_id: userId,
        source_id: source?.id ?? null,
        raw_text: result.ocr_text || null,
        raw_url: raw_url ?? null,
        image_path,
        capture_method: "screenshot",
        status,
        confidence: result.confidence,
        suggested_category: result.category,
        suggested_entity: result.entity_candidates[0] ?? null,
        sentiment: result.sentiment,
      })
      .select()
      .single();

    await logEvent(client, userId, "capture_created", { capture_method: "screenshot", status });
    return json({ capture });
  } catch (err) {
    if (err instanceof Response) return err;
    return json({ error: String(err) }, 500);
  }
});
