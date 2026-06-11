// Instrumentation: write a row to events_log. Best-effort — never blocks the caller.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

export async function logEvent(
  client: SupabaseClient,
  userId: string,
  eventType: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  try {
    await client.from("events_log").insert({
      user_id: userId,
      event_type: eventType,
      payload_json: payload,
    });
  } catch (_) {
    // Instrumentation must never break the user-facing path.
  }
}
