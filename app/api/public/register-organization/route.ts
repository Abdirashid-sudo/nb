import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isDemoMode, isSupabaseConfigured } from "@/lib/supabase-config";
import { rpcErrorResponse } from "@/lib/server-state";
import { sendAdminNewRegistration, sendRegistrationReceived } from "@/lib/email";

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

  const contact = String(body.contact ?? "");
  const email = String(body.email ?? "");
  const note = String(body.note ?? "");

  const { error } = await sb.rpc("register_organization", {
    p_name: name,
    p_contact: contact,
    p_email: email,
    p_note: note,
  });
  if (error) return rpcErrorResponse(error);

  // Email is best-effort: registration already succeeded, so never fail the
  // request because a notification could not be delivered.
  await Promise.all([
    email
      ? sendRegistrationReceived({ to: email, organizationName: name, contact })
      : Promise.resolve(null),
    sendAdminNewRegistration({ organizationName: name, contact, email, note }),
  ]);

  return NextResponse.json({ ok: true, status: "pending" });
}
