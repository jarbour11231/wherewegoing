// whatsapp-parse — parse an exported .txt, classify every message with thread
// context, and persist captures routed by confidence.
//   POST { text: "<full export>", source_name?: "Foodie WhatsApp group" }
//   → { created, confirmed, review, discarded, captures: [...] }
//
// >=0.80 → confirmed (auto-add, will be enriched)
// 0.50–0.79 → pending (lands in the review queue)
// <0.50 → discarded (logged, not surfaced)
import { json, preflight } from "../_shared/cors.ts";
import { requireUser, userClient } from "../_shared/supabase.ts";
import { parseExport, precededByQuery } from "../_shared/whatsapp.ts";
import { classifyMessages } from "../_shared/classify_llm.ts";
import { route } from "../_shared/classifier.ts";
import { logEvent } from "../_shared/log.ts";

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  try {
    const client = userClient(req);
    const userId = await requireUser(client);
    const { text, source_name } = await req.json();
    if (!text || typeof text !== "string") return json({ error: "text required" }, 400);

    // 1. Parse the export into clean messages (drops media/system lines).
    const messages = parseExport(text);
    if (messages.length === 0) return json({ created: 0, captures: [] });

    // 2. Find/create the WhatsApp source for provenance.
    const sourceName = source_name || "WhatsApp group";
    const { data: source } = await client
      .from("sources")
      .insert({ user_id: userId, type: "whatsapp_group", name: sourceName })
      .select("id")
      .single();
    const sourceId = source?.id ?? null;

    // 3. Classify with surrounding-thread context.
    const items = messages.map((m, i) => ({
      text: m.text,
      context: messages.slice(Math.max(0, i - 3), i).map((x) => `${x.sender}: ${x.text}`),
      precededByQuery: precededByQuery(messages, i),
    }));
    const classifications = await classifyMessages(items);

    // 4. Persist only rec-shaped messages; chatter/query/logistics are dropped.
    const rows = [];
    let confirmed = 0, review = 0, discarded = 0;
    for (let i = 0; i < classifications.length; i++) {
      const c = classifications[i];
      const r = route(c.confidence);
      if (c.label !== "recommendation") { discarded++; continue; }
      if (r === "discarded") { discarded++; continue; }
      if (r === "confirmed") confirmed++; else review++;

      rows.push({
        user_id: userId,
        source_id: sourceId,
        raw_text: messages[i].text,
        capture_method: "whatsapp_export",
        status: r === "confirmed" ? "confirmed" : "pending",
        confidence: c.confidence,
        suggested_category: c.category,
        suggested_entity: c.entity_candidates[0] ?? null,
        sentiment: c.sentiment,
        context_note: items[i].context.join(" | ").slice(0, 500),
      });
    }

    let created: Array<Record<string, unknown>> = [];
    if (rows.length > 0) {
      const { data } = await client.from("captures").insert(rows).select();
      created = data ?? [];
    }

    await logEvent(client, userId, "capture_created", {
      capture_method: "whatsapp_export",
      parsed: messages.length,
      created: created.length,
      confirmed, review, discarded,
    });

    return json({ created: created.length, confirmed, review, discarded, captures: created });
  } catch (err) {
    if (err instanceof Response) return err;
    return json({ error: String(err) }, 500);
  }
});
