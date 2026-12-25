import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { generateAccountLink, isAdminConfigured, supabaseAdmin } from "@/lib/supabase-admin";
import { sendClientInvitation } from "@/lib/email";

const CLIENT_ROLES = ["Account Manager", "Account Supervisor", "Operational User"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    if (ctx.role !== "Admin") {
      return NextResponse.json({ error: "Only an Administrator can add organization users." }, { status: 403 });
    }

    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "");
    const organizationId = String(body.organizationId ?? "");
    const displayName = String(body.displayName ?? "").trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!CLIENT_ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid client role." }, { status: 400 });
    }
    if (!organizationId) {
      return NextResponse.json({ error: "Choose an organization." }, { status: 400 });
    }

    const admin = supabaseAdmin();
    if (!admin || !isAdminConfigured()) {
      console.error("[client-users] invitation service not configured", { serviceRolePresent: !!process.env.SUPABASE_SERVICE_ROLE_KEY });
      return NextResponse.json(
        { error: "Organization invitations aren't available right now. Contact your system administrator." },
        { status: 503 }
      );
    }

    const { data: org, error: orgError } = await sb
      .from("clients")
      .select("id,name,status")
      .eq("id", organizationId)
      .maybeSingle();
    if (orgError) return rpcErrorResponse(orgError);
    if (!org) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }
    if (org.status !== "active" && org.status !== "pending") {
      return NextResponse.json({ error: "This organization is not available for users." }, { status: 409 });
    }

    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id,account_type,organization_id")
      .eq("email", email)
      .maybeSingle();
    if (lookupError) {
      return NextResponse.json({ error: "Could not check the existing account. Try again." }, { status: 500 });
    }
    if (existing?.account_type === "staff") {
      return NextResponse.json(
        { error: "This email already belongs to an NB Courier staff account." },
        { status: 409 }
      );
    }
    if (existing?.organization_id && existing.organization_id !== organizationId) {
      return NextResponse.json(
        { error: "This user already belongs to another organization." },
        { status: 409 }
      );
    }

    const link = await generateAccountLink(email, displayName);
    if (!link.userId) {
      return NextResponse.json({ error: "Could not send the invitation. Check the email address and try again." }, { status: 400 });
    }

    const { error } = await sb.rpc("assign_organization_user", {
      p_user_id: link.userId,
      p_organization_id: organizationId,
      p_role: role,
      p_display_name: displayName,
    });
    if (error) {
      console.error("[client-users] assign_organization_user failed", error);
      return rpcErrorResponse(error);
    }

    const emailResult = link.url
      ? await sendClientInvitation({
          to: email,
          role,
          organizationName: org.name as string,
          displayName: displayName || undefined,
          actionLink: link.url,
          track: {
            sb,
            purpose: "client_invitation",
            clientId: organizationId,
            entityType: "profile",
            entityId: link.userId ?? null,
          },
        })
      : await (async () => {
          const { logEmailAttempt } = await import("@/lib/email");
          await logEmailAttempt(sb, {
            purpose: "client_invitation",
            to: email,
            subject: `You're invited to ${org.name} on NB Courier`,
            status: "failed",
            error: link.error ?? "Could not create an invitation link.",
            clientId: organizationId,
            entityType: "profile",
            entityId: link.userId ?? null,
          });
          return { ok: false, skipped: true as const };
        })();

    await audit(sb, ctx, req, {
      action: "client.user.invited",
      entityType: "profile",
      entityId: link.userId ?? null,
      clientId: organizationId,
      newValues: { email, role, displayName },
    });
    return NextResponse.json({
      ok: true,
      userId: link.userId,
      invited: !!link.url,
      emailSent: emailResult.ok,
    });
  });
}
