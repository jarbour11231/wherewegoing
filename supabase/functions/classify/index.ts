// classify — stateless classification endpoint.
// POST { messages: [{ text, context?, precededByQuery? }] }
//   → { results: [{ ...classification, route }] }
// Pure classification; does not write to the DB (whatsapp-parse/ocr persist captures).
import { json, preflight } from "../_shared/cors.ts";
import { classifyMessages } from "../_shared/classify_llm.ts";
import { route } from "../_shared/classifier.ts";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  try {
    const { messages } = await req.json();
    if (!Array.isArray(messages)) return json({ error: "messages[] required" }, 400);

    const classifications = await classifyMessages(messages);
    const results = classifications.map((c) => ({ ...c, route: route(c.confidence) }));
    return json({ results });
  } catch (err) {
    return json({ error: String(err) }, 500);
  }
});
