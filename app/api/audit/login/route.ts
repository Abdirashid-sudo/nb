import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { requestMeta } from "@/lib/server-state";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    email?: unknown;
    result?: unknown;
    reason?: unknown;
  };
  const sb = supabaseServer();
  if (!sb) return NextResponse.json({ ok: true, skipped: true });

  const { ip, userAgent } = requestMeta(req);
  await sb.rpc("record_login_attempt", {
    p_email: String(body.email ?? "").slice(0, 320),
    p_result: body.result === "success" ? "success" : "failure",
    p_ip: ip,
    p_user_agent: userAgent,
    p_reason: String(body.reason ?? "").slice(0, 500),
  });
  return NextResponse.json({ ok: true });
}
