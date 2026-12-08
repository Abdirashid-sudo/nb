import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { sendOrganizationApproved } from "@/lib/email";

const STATUSES = ["active", "suspended", "deactivated"] as const;

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const slot = Number(body.slot);
    if (!Number.isInteger(slot)) {
      return NextResponse.json({ error: "Invalid organization." }, { status: 400 });
    }
    const status = String(body.status ?? "").toLowerCase();
    const legacyApprove = body.approve === undefined ? undefined : !!body.approve;
    const target =
      (STATUSES as readonly string[]).includes(status)
        ? status
        : legacyApprove === undefined
          ? ""
          : legacyApprove
            ? "active"
            : "deactivated";
    if (!target) {
      return NextResponse.json({ error: "Choose a valid organization status." }, { status: 400 });
    }
    const reason = String(body.reason ?? "").trim();

    const { data: org, error: findError } = await sb
      .from("clients")
      .select("id,name,status,registration_email,contact_email")
      .eq("slot", slot)
      .maybeSingle();
    if (findError) return rpcErrorResponse(findError);
    if (!org) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }
    const { error } = await sb.rpc("set_client_status", {
      p_client_id: org.id,
      p_status: target,
      p_reason: reason,
    });
    if (error) return rpcErrorResponse(error);

    await audit(sb, ctx, req, {
      action: target === "active" ? "client.reactivated" : target === "suspended" ? "client.suspended" : "client.deactivated",
      entityType: "client",
      entityId: org.id as string,
      clientId: org.id as string,
      reason,
      oldValues: { status: org.status },
      newValues: { status: target },
    });

    const approvalRecipient =
      (org.registration_email as string | null) || (org.contact_email as string | null);
    if (target === "active" && org.status !== "active" && approvalRecipient) {
      await sendOrganizationApproved({
        to: approvalRecipient,
        organizationName: org.name,
        track: {
          sb,
          purpose: "organization_approved",
          clientId: org.id as string,
          entityType: "client",
          entityId: org.id as string,
        },
      });
    }

    return NextResponse.json({ ok: true });
  });
}
