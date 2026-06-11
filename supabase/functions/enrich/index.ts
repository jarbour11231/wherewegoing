// enrich — resolve confirmed captures to real Places/Movies, dedupe by canonical_ref
// (merge + stack an endorsement, never a duplicate item), and stamp metadata.
//   POST { capture_ids?: [...] }   // default: all confirmed, not-yet-enriched captures
//   → { enriched: [item], merged, created }
import { json, preflight } from "../_shared/cors.ts";
import { requireUser, userClient } from "../_shared/supabase.ts";
import { callAnthropicJSON, hasAnthropic, SONNET } from "../_shared/anthropic.ts";
import { resolveMovie, resolvePlace, type ResolvedItem } from "../_shared/enrich_providers.ts";
import { logEvent } from "../_shared/log.ts";
import type { Category } from "../_shared/classifier.ts";

interface Extracted { name: string; category: Exclude<Category, null>; search_query: string }

async function extractEntity(rawText: string, suggested: Category): Promise<Extracted> {
  if (hasAnthropic()) {
    try {
      const out = await callAnthropicJSON<Extracted>({
        model: SONNET,
        system:
          `Extract the single real entity to save from this recommendation message. Return ONLY JSON:
{ "name": "canonical name", "category": "restaurant"|"movie"|"event"|"date_idea",
  "search_query": "a query to resolve it via Google Places or TMDB" }`,
        content: rawText,
        maxTokens: 256,
      });
      if (out?.name) return out;
    } catch (_) { /* fall through */ }
  }
  // Heuristic fallback: best capitalised phrase as the name.
  const m = rawText.match(/\b([A-Z][a-zA-Z'’]+(?:\s+[A-Z][a-zA-Z'’]+){0,3})\b/);
  const name = m?.[1] ?? rawText.slice(0, 60);
  const category = (suggested ?? "restaurant") as Exclude<Category, null>;
  return { name, category, search_query: name };
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  try {
    const client = userClient(req);
    const userId = await requireUser(client);
    const { capture_ids } = await req.json().catch(() => ({}));

    // Profile gives a location bias for Place resolution.
    const { data: profile } = await client
      .from("profiles").select("home_lat, home_lng").eq("id", userId).maybeSingle();
    const near = profile?.home_lat != null
      ? { lat: profile.home_lat as number, lng: profile.home_lng as number }
      : null;

    // Target captures: explicit ids, or all confirmed.
    let q = client.from("captures").select("*").eq("user_id", userId).eq("status", "confirmed");
    if (Array.isArray(capture_ids) && capture_ids.length) q = q.in("id", capture_ids);
    const { data: captures } = await q;

    const enriched = [];
    let merged = 0, created = 0;

    for (const cap of captures ?? []) {
      // Skip captures already turned into an endorsement (idempotent re-runs).
      const { count } = await client
        .from("endorsements").select("id", { count: "exact", head: true }).eq("capture_id", cap.id);
      if ((count ?? 0) > 0) continue;

      const ext = await extractEntity(cap.raw_text ?? cap.suggested_entity ?? "", cap.suggested_category);
      const category = (cap.suggested_category ?? ext.category) as Exclude<Category, null>;

      // Resolve against the right provider; null → text-only item.
      let resolved: ResolvedItem | null = null;
      if (category === "movie") resolved = await resolveMovie(ext.search_query);
      else if (category === "restaurant" || category === "event") {
        resolved = await resolvePlace(ext.search_query, near);
      }

      const itemFields = {
        user_id: userId,
        category,
        name: resolved?.name ?? ext.name,
        canonical_ref: resolved?.canonical_ref ?? null,
        address: resolved?.address ?? null,
        lat: resolved?.lat ?? null,
        lng: resolved?.lng ?? null,
        price_tier: resolved?.price_tier ?? null,
        hours_json: resolved?.hours_json ?? null,
        link: resolved?.link ?? null,
        image_url: resolved?.image_url ?? null,
      };

      // Dedupe: prefer canonical_ref, fall back to (category, name) match.
      let item: { id: string } | null = null;
      if (itemFields.canonical_ref) {
        const { data } = await client.from("items").select("id")
          .eq("user_id", userId).eq("canonical_ref", itemFields.canonical_ref).maybeSingle();
        item = data;
      }
      if (!item) {
        const { data } = await client.from("items").select("id")
          .eq("user_id", userId).eq("category", category).ilike("name", itemFields.name).maybeSingle();
        item = data;
      }

      if (item) {
        merged++;
      } else {
        const { data } = await client.from("items").insert(itemFields).select("id").single();
        item = data;
        created++;
      }
      if (!item) continue;

      // Stack the endorsement — provenance is sacred.
      await client.from("endorsements").insert({
        user_id: userId,
        item_id: item.id,
        source_id: cap.source_id,
        capture_id: cap.id,
        sentiment: cap.sentiment,
        note: cap.raw_text?.slice(0, 280) ?? null,
      });

      enriched.push({ item_id: item.id, ...itemFields });
    }

    await logEvent(client, userId, "item_enriched", {
      processed: (captures ?? []).length, created, merged,
    });
    return json({ enriched, created, merged });
  } catch (err) {
    if (err instanceof Response) return err;
    return json({ error: String(err) }, 500);
  }
});
