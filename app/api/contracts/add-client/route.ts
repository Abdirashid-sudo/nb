import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";
import { clientDetailsError, normalizeClientDetails, type ClientDetails } from "@/lib/account-fields";
import { sendRegistrationReceived } from "@/lib/email";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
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
      companyIdentifier: String(body.companyIdentifier ?? ""),
      taxId: String(body.taxId ?? ""),
      billingContactName: String(body.billingContactName ?? ""),
      billingContactEmail: String(body.billingContactEmail ?? ""),
      billingContactPhone: String(body.billingContactPhone ?? ""),
    });
    const invalid = clientDetailsError(details);
    if (invalid) {
      return NextResponse.json({ error: invalid }, { status: 400 });
    }
    const { error } = await sb.rpc("add_client", {
      p_name: details.name,
      p_first_name: details.firstName,
      p_last_name: details.lastName,
      p_gender: details.gender,
      p_company_address: details.companyAddress,
      p_phone: details.phone,
      p_contact_name: details.contactName,
      p_contact_phone: details.contactPhone,
      p_contact_email: details.contactEmail,
      p_company_identifier: details.companyIdentifier ?? "",
      p_tax_id: details.taxId ?? "",
      p_billing_contact_name: details.billingContactName ?? "",
      p_billing_contact_email: details.billingContactEmail ?? "",
      p_billing_contact_phone: details.billingContactPhone ?? "",
    });
    if (error) return rpcErrorResponse(error);

    if (details.contactEmail) {
      await sendRegistrationReceived({
        to: details.contactEmail,
        organizationName: details.name,
        contact: details.contactName,
        track: { sb, purpose: "registration_received", entityType: "client" },
      });
    }

    return NextResponse.json({ ok: true });
  });
}
