import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase-server";
import { isDemoMode, isSupabaseConfigured } from "@/lib/supabase-config";
import { rpcErrorResponse } from "@/lib/server-state";
import { sendAdminNewRegistration, sendRegistrationReceived } from "@/lib/email";
import { clientDetailsError, normalizeClientDetails, type ClientDetails } from "@/lib/account-fields";

export async function POST(req: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const details: ClientDetails = normalizeClientDetails({
    name: String(body.name ?? ""),
    firstName: String(body.firstName ?? ""),
    lastName: String(body.lastName ?? ""),
    gender: String(body.gender ?? ""),
    companyAddress: String(body.companyAddress ?? ""),
    phone: String(body.phone ?? ""),
    contactName: String(body.contactName ?? body.contact ?? ""),
    contactPhone: String(body.contactPhone ?? ""),
    contactEmail: String(body.contactEmail ?? ""),
  });
  const invalid = clientDetailsError(details);
  if (invalid) {
    return NextResponse.json({ error: invalid }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const note = String(body.note ?? "");
  const contactEmail = email || details.contactEmail;

  // Demo mode has no database; acknowledge so the review form still works.
  if (isDemoMode || !isSupabaseConfigured) {
    return NextResponse.json({ ok: true, status: "pending", demo: true });
  }

  const sb = supabaseServer();
  if (!sb) {
    return NextResponse.json({ error: "Registration is not connected." }, { status: 503 });
  }

  const { error } = await sb.rpc("register_organization", {
    p_name: details.name,
    p_first_name: details.firstName,
    p_last_name: details.lastName,
    p_gender: details.gender,
    p_company_address: details.companyAddress,
    p_phone: details.phone,
    p_contact_name: details.contactName,
    p_contact_phone: details.contactPhone,
    p_contact_email: details.contactEmail,
    p_email: contactEmail,
    p_note: note,
  });
  if (error) return rpcErrorResponse(error);

  // Email is best-effort: registration already succeeded, so never fail the
  // request because a notification could not be delivered.
  const confirmationRecipients = Array.from(
    new Set([email, details.contactEmail].map((value) => value.trim()).filter(Boolean))
  );
  await Promise.all([
    ...confirmationRecipients.map((to) =>
      sendRegistrationReceived({
        to,
        organizationName: details.name,
        contact: details.contactName,
        track: { sb, purpose: "registration_received", entityType: "client" },
      })
    ),
    sendAdminNewRegistration({
      organizationName: details.name,
      contact: details.contactName,
      email: contactEmail,
      note,
      track: { sb, purpose: "registration_review", entityType: "client" },
    }),
  ]);

  return NextResponse.json({ ok: true, status: "pending" });
}
