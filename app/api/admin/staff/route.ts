import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { sendStaffInvitation } from "@/lib/email";

const STAFF_ROLES = ["Admin", "Manager", "Dispatcher", "Driver"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    if (ctx.role !== "Admin") {
      return NextResponse.json({ error: "Only an Administrator can add staff." }, { status: 403 });
    }

    const email = String(body.email ?? "").trim().toLowerCase();
    const role = String(body.role ?? "");
    const displayName = String(body.displayName ?? "").trim();
    const driverIdxRaw = body.driverIdx;
    const driverIdx =
      driverIdxRaw === undefined || driverIdxRaw === null || driverIdxRaw === ""
        ? null
        : Number(driverIdxRaw);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!STAFF_ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid staff role." }, { status: 400 });
    }
    if (driverIdx !== null && (!Number.isInteger(driverIdx) || driverIdx < 0)) {
      return NextResponse.json({ error: "Invalid driver slot." }, { status: 400 });
    }

    const admin = supabaseAdmin();
    if (!admin) {
      return NextResponse.json(
        { error: "Staff invitations require SUPABASE_SERVICE_ROLE_KEY to be configured." },
        { status: 503 }
      );
    }

    // Never convert an existing client-organization user into staff by accident.
    const { data: existing, error: lookupError } = await admin
      .from("profiles")
      .select("id,account_type")
      .eq("email", email)
      .maybeSingle();
    if (lookupError) {
      return NextResponse.json({ error: lookupError.message }, { status: 500 });
    }
    if (existing?.account_type === "client") {
      return NextResponse.json(
        { error: "This email already belongs to a client organization account." },
        { status: 409 }
      );
    }

    const actionLink = await invitationLink(admin, email, displayName);
    if (!actionLink.userId) {
      return NextResponse.json({ error: actionLink.error }, { status: 400 });
    }

    const { error } = await sb.rpc("upsert_staff_profile", {
      p_user_id: actionLink.userId,
      p_role: role,
      p_display_name: displayName,
      p_driver_idx: driverIdx,
    });
    if (error) return rpcErrorResponse(error);

    const emailResult = actionLink.url
      ? await sendStaffInvitation({
          to: email,
          role,
          displayName: displayName || undefined,
          actionLink: actionLink.url,
        })
      : { ok: false, skipped: true as const };

    return NextResponse.json({
      ok: true,
      userId: actionLink.userId,
      invited: !!actionLink.url,
      emailSent: emailResult.ok,
    });
  });
}

async function invitationLink(
  admin: NonNullable<ReturnType<typeof supabaseAdmin>>,
  email: string,
  displayName: string
): Promise<{ userId?: string; url?: string; error?: string }> {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const redirectTo = `${appUrl}/set-password`;
  const data = displayName ? { display_name: displayName } : undefined;

  const invite = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { redirectTo, data },
  });
  if (!invite.error && invite.data?.user) {
    return { userId: invite.data.user.id, url: invite.data.properties?.action_link };
  }

  // The user may already exist in Supabase Auth; send a recovery link instead.
  const recovery = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });
  if (!recovery.error && recovery.data?.user) {
    return { userId: recovery.data.user.id, url: recovery.data.properties?.action_link };
  }

  return { error: recovery.error?.message || invite.error?.message || "Could not create invitation." };
}
