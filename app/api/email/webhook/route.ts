import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

/**
 * Resend delivery webhook. When a provider webhook is configured, delivery
 * confirmations/bounces are written to the notification log so staff see
 * confirmed delivery where the provider reports it.
 */
export async function POST(req: Request) {
  let body: { type?: string; data?: { email_id?: string } } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }
  const providerId = String(body.data?.email_id ?? "").trim();
  const type = String(body.type ?? "");
  if (!providerId || !type) return NextResponse.json({ ok: true });

  const sb = supabaseAdmin();
  if (!sb) return NextResponse.json({ ok: true });

  const status = type === "email.delivered"
    ? "delivered"
    : type === "email.bounced" || type === "email.complained" || type === "email.failed"
      ? "failed"
      : null;
  if (!status) return NextResponse.json({ ok: true });

  const { data: message } = await sb
    .from("email_messages")
    .select("id")
    .eq("provider_id", providerId)
    .maybeSingle();
  if (message?.id) {
    await sb.rpc("update_email_message", {
      p_id: message.id,
      p_status: status,
      p_error: status === "failed" ? `Provider reported ${type}` : null,
      p_attempted: false,
      p_provider_id: providerId,
    });
  }
  return NextResponse.json({ ok: true });
}
