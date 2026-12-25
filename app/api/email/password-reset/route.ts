import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { generateRecoveryLink, isAdminConfigured } from "@/lib/supabase-admin";
import { logEmailAttempt, sendPasswordReset } from "@/lib/email";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: unknown };
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }

  const sb = supabaseServer();
  if (!sb) {
    return NextResponse.json({ error: "Workspace isn't connected yet." }, { status: 503 });
  }

  // Account existence is never disclosed; use the admin API to generate the
  // recovery link for real accounts and log the attempt either way.
  if (!isAdminConfigured()) {
    await logEmailAttempt(sb, {
      purpose: "password_reset",
      to: email,
      subject: "Reset your NB Courier password",
      status: "failed",
      error: "Invitation service is not configured (SUPABASE_SERVICE_ROLE_KEY).",
      entityType: "session",
    });
    return NextResponse.json({ ok: true, emailSent: false });
  }

  const link = await generateRecoveryLink(email);
  if (!link.url) {
    await logEmailAttempt(sb, {
      purpose: "password_reset",
      to: email,
      subject: "Reset your NB Courier password",
      status: "skipped",
      error: "No account matches that email address.",
      entityType: "session",
    });
    return NextResponse.json({ ok: true, emailSent: false });
  }

  const result = await sendPasswordReset({
    to: email,
    actionLink: link.url,
    track: {
      sb,
      purpose: "password_reset",
      entityType: "session",
      entityId: link.userId ?? null,
    },
  });
  return NextResponse.json({ ok: true, emailSent: result.ok });
}
