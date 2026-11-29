import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isDemoMode, isSupabaseConfigured } from "@/lib/supabase-config";
import { rpcErrorResponse } from "@/lib/server-state";

export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  if (name.length < 2) {
    return NextResponse.json({ error: "Organization name is required." }, { status: 400 });
  }

  // Demo mode has no database; acknowledge so the review form still works.
  if (isDemoMode || !isSupabaseConfigured) {
    return NextResponse.json({ ok: true, status: "pending", demo: true });
  }

  const sb = supabaseServer();
  if (!sb) {
    return NextResponse.json({ error: "Registration is not connected." }, { status: 503 });
  }

  const { error } = await sb.rpc("register_organization", {
    p_name: name,
    p_contact: String(body.contact ?? ""),
    p_email: String(body.email ?? ""),
    p_note: String(body.note ?? ""),
  });
  if (error) return rpcErrorResponse(error);
  return NextResponse.json({ ok: true, status: "pending" });
}
