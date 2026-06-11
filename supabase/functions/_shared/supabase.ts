// Supabase clients for Edge Functions.
//
// `userClient` forwards the caller's JWT so every query runs as the authenticated
// user with RLS enforced — functions can never touch another user's rows.
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";

export function userClient(req: Request): SupabaseClient {
  const authHeader = req.headers.get("Authorization") ?? "";
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } },
  );
}

export async function requireUser(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Response("Unauthorized", { status: 401 });
  return data.user.id;
}
