// Shared Supabase/demo configuration. Safe to import from client, server and edge.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseUrl = url;
export const supabaseAnonKey = anon;

export const isSupabaseConfigured =
  !!url && !!anon && !url.includes("your-project");

/**
 * Explicit opt-in demo authentication. Never enable this on a deployment that
 * holds real data — it bypasses Supabase Auth and uses fixed demo accounts.
 */
export const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

export function safeNextPath(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return "/app";
  }
  return next;
}
