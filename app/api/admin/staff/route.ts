import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";
import { generateAccountLink, isAdminConfigured, supabaseAdmin } from "@/lib/supabase-admin";
import { sendStaffInvitation } from "@/lib/email";

const STAFF_ROLES = ["Admin", "Manager", "Dispatcher", "Driver"];

function isMissingFunction(error: { message: string; code?: string }): boolean {
  return error.code === "PGRST202" || /could not find the function|schema cache/i.test(error.message);
}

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
      console.error("[staff] invitation service not configured", { serviceRolePresent: !!process.env.SUPABASE_SERVICE_ROLE_KEY });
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

    let provisionError: { message: string; code?: string } | null = (
      await sb.rpc("upsert_staff_profile", {
        p_user_id: link.userId,
        p_role: role,
        p_display_name: displayName,
        p_driver_idx: driverIdx,
      })
    ).error;

    // Tolerate databases that have not yet re-run the schema: the older
    // function accepted three arguments. Retry it and set the driver slot
    // directly so invitations keep working during a rolling deploy.
    if (provisionError && isMissingFunction(provisionError)) {
      console.warn("[staff] upsert_staff_profile has no driver-slot argument; using legacy signature");
      provisionError = (
        await sb.rpc("upsert_staff_profile", {
          p_user_id: link.userId,
          p_role: role,
          p_display_name: displayName,
        })
      ).error;

      if (!provisionError && driverIdx !== null) {
        const { data: slot, error: slotError } = await admin
          .from("drivers")
          .select("slot")
          .eq("slot", driverIdx)
          .maybeSingle();
        if (slotError || !slot) {
          provisionError = slotError ?? { message: "Unknown driver slot" };
        } else {
          const { error: updateError } = await admin
            .from("profiles")
            .update({ driver_idx: driverIdx })
            .eq("id", link.userId);
          if (updateError) provisionError = updateError;
        }
      }
    }

    if (provisionError) {
      console.error("[staff] upsert_staff_profile failed", provisionError);
      return rpcErrorResponse(provisionError);
    }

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
