import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";
import { sendOrganizationApproved } from "@/lib/email";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const slot = Number(body.slot);
    const approve = !!body.approve;
    if (!Number.isInteger(slot)) {
      return NextResponse.json({ error: "Invalid organization." }, { status: 400 });
    }
    const { data: org, error: findError } = await sb
      .from("clients")
      .select("id,name,registration_email,contact_email")
      .eq("slot", slot)
      .maybeSingle();
    if (findError) return rpcErrorResponse(findError);
    if (!org) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }
    const { error } = await sb.rpc("review_organization", {
      p_organization_id: org.id,
      p_approve: approve,
    });
    if (error) return rpcErrorResponse(error);

    const approvalRecipient =
      (org.registration_email as string | null) || (org.contact_email as string | null);
    if (approve && approvalRecipient) {
      await sendOrganizationApproved({
        to: approvalRecipient,
        organizationName: org.name,
      });
    }

    return NextResponse.json({ ok: true });
  });
}
