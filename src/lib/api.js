// Client API — the browser ONLY talks to Supabase (data API + Edge Functions).
// It never calls Anthropic / Places / TMDB directly; those keys live server-side.
import { supabase } from "./supabase.js";

async function uid() {
  const { data } = await supabase.auth.getUser();
  return data.user?.id;
}

function fn(name, body) {
  return supabase.functions.invoke(name, { body });
}

export async function logEvent(eventType, payload = {}) {
  const user_id = await uid();
  if (!user_id) return;
  await supabase.from("events_log").insert({ user_id, event_type: eventType, payload_json: payload });
}

// ---- Profile ---------------------------------------------------------------
export async function getProfile() {
  const { data } = await supabase.from("profiles").select("*").maybeSingle();
  return data;
}

export async function updateProfile(patch) {
  const id = await uid();
  const { data } = await supabase.from("profiles").update(patch).eq("id", id).select().single();
  return data;
}

// ---- Sources ---------------------------------------------------------------
async function ensureSource(type, name) {
  const user_id = await uid();
  const { data } = await supabase
    .from("sources").insert({ user_id, type, name }).select("id").single();
  return data?.id;
}

// ---- Capture ---------------------------------------------------------------
// Manual + paste-link saves: one action, high confidence, resolved async.
export async function captureManual({ text, category, sourceName }) {
  const user_id = await uid();
  const source_id = await ensureSource("manual", sourceName || "Manual add");
  const { data: capture } = await supabase
    .from("captures")
    .insert({
      user_id, source_id, raw_text: text, capture_method: "manual",
      status: "confirmed", confidence: 0.95, suggested_category: category || null,
      suggested_entity: text,
    })
    .select().single();
  await logEvent("capture_created", { capture_method: "manual" });
  // Fire-and-forget enrichment; the optimistic UI doesn't wait.
  fn("enrich", { capture_ids: [capture.id] });
  return capture;
}

export async function captureLink({ url, text }) {
  const user_id = await uid();
  const source_id = await ensureSource("link", "Pasted link");
  const { data: capture } = await supabase
    .from("captures")
    .insert({
      user_id, source_id, raw_url: url, raw_text: text || url,
      capture_method: "paste_link", status: "confirmed", confidence: 0.9,
    })
    .select().single();
  await logEvent("capture_created", { capture_method: "paste_link" });
  fn("enrich", { capture_ids: [capture.id] });
  return capture;
}

export async function captureWhatsApp(text, sourceName) {
  const { data, error } = await fn("whatsapp-parse", { text, source_name: sourceName });
  if (error) throw error;
  return data;
}

// Upload a screenshot to storage, then OCR → capture.
export async function captureScreenshot(file) {
  const user_id = await uid();
  const ext = file.name.split(".").pop() || "png";
  const path = `${user_id}/${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await supabase.storage.from("screenshots").upload(path, file);
  if (upErr) throw upErr;
  const { data, error } = await fn("ocr", { image_path: path });
  if (error) throw error;
  return data;
}

// ---- Review queue ----------------------------------------------------------
export async function getPendingCaptures() {
  const { data } = await supabase
    .from("captures").select("*").eq("status", "pending").order("created_at", { ascending: false });
  return data ?? [];
}

export async function keepCapture(id) {
  await supabase.from("captures").update({ status: "confirmed" }).eq("id", id);
  await logEvent("review_action", { action: "keep", capture_id: id });
  const { data, error } = await fn("enrich", { capture_ids: [id] });
  if (error) throw error;
  return data;
}

export async function discardCapture(id) {
  await supabase.from("captures").update({ status: "discarded" }).eq("id", id);
  // Corrections are logged so the classifier threshold can be tuned later.
  await logEvent("review_action", { action: "discard", capture_id: id });
}

export async function pendingCount() {
  const { count } = await supabase
    .from("captures").select("id", { count: "exact", head: true }).eq("status", "pending");
  return count ?? 0;
}

// ---- Pool ------------------------------------------------------------------
export async function getPool({ category } = {}) {
  let q = supabase
    .from("items")
    .select("*, endorsements(note, sentiment, sources(type, name))")
    .order("created_at", { ascending: false });
  if (category) q = q.eq("category", category);
  const { data } = await q;
  return (data ?? []).map((item) => ({
    ...item,
    endorsement_count: item.endorsements?.length ?? 0,
    provenance: (item.endorsements ?? [])
      .map((e) => e.sources?.name)
      .filter(Boolean),
  }));
}

// ---- Recall ----------------------------------------------------------------
export async function recommend({ query = "", mode = "ask", exclude_ids = [] } = {}) {
  const { data, error } = await fn("recommend", { query, mode, exclude_ids });
  if (error) throw error;
  return data;
}

export async function sendFeedback(item_id, action) {
  const user_id = await uid();
  await supabase.from("feedback").insert({ user_id, item_id, action });
  // "We went & loved it" promotes toward favorite: mark visited.
  if (action === "went_loved" || action === "went_meh") {
    await supabase.from("items").update({ visited: true }).eq("id", item_id);
  }
  await logEvent("feedback", { item_id, action });
}
