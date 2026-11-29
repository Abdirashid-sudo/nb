import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";
import { generateAccountLink, isAdminConfigured, supabaseAdmin } from "@/lib/supabase-admin";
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
    if (!admin || !isAdminConfigured()) {
      return NextResponse.json(
        { error: "Staff invitations aren't available right now. Contact your system administrator." },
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
      return NextResponse.json({ error: "Could not check the existing account. Try again." }, { status: 500 });
    }
    if (existing?.account_type === "client") {
      return NextResponse.json(
        { error: "This email already belongs to a client organization account." },
        { status: 409 }
      );
    }

    const link = await generateAccountLink(email, displayName);
    if (!link.userId) {
      return NextResponse.json({ error: "Could not send the invitation. Check the email address and try again." }, { status: 400 });
    }

    const { error } = await sb.rpc("upsert_staff_profile", {
      p_user_id: link.userId,
      p_role: role,
      p_display_name: displayName,
      p_driver_idx: driverIdx,
    });
    if (error) return rpcErrorResponse(error);

    const emailResult = link.url
      ? await sendStaffInvitation({
          to: email,
          role,
          displayName: displayName || undefined,
          actionLink: link.url,
        })
      : { ok: false, skipped: true as const };

    return NextResponse.json({
      ok: true,
      userId: link.userId,
      invited: !!link.url,
      emailSent: emailResult.ok,
    });
  });
}
