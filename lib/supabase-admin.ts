import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabaseUrl } from "./supabase-config";

/**
 * Server-only Supabase client using the service-role key. Never import this
 * from a client component. The key must stay out of NEXT_PUBLIC_ variables.
 */
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

export function isAdminConfigured(): boolean {
  return isSupabaseConfigured && !!serviceRoleKey;
}

export function supabaseAdmin(): SupabaseClient | null {
  if (!isAdminConfigured()) return null;
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
