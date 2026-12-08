import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: unknown };
  const email = String(body.email ?? "").trim().toLowerCase();
  const sb = supabaseServer();
  if (sb && email) {
    await sb.rpc("record_password_reset", { p_email: email }).then(
      () => undefined,
      () => undefined
    );
  }
  return NextResponse.json({ ok: true });
}
