import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { generateAccountLink, isAdminConfigured, supabaseAdmin } from "@/lib/supabase-admin";
import { sendStaffInvitation } from "@/lib/email";
import { normalizeStaffDetails, staffDetailsError, type StaffDetails } from "@/lib/account-fields";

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
    const details: StaffDetails = normalizeStaffDetails({
      staffKind: body.staffKind === "company" ? "company" : "individual",
      companyName: String(body.companyName ?? ""),
      firstName: String(body.firstName ?? ""),
      lastName: String(body.lastName ?? ""),
      middleInitial: String(body.middleInitial ?? ""),
      ssn: String(body.ssn ?? ""),
      tin: String(body.tin ?? ""),
      address1: String(body.address1 ?? ""),
      address2: String(body.address2 ?? ""),
      city: String(body.city ?? ""),
      state: String(body.state ?? ""),
      zip: String(body.zip ?? ""),
    });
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

    // Existing staff can be re-invited even when their profile predates the
    // identity fields; editing enforces the full details separately.
    if (!existing) {
      const invalidDetails = staffDetailsError(details);
      if (invalidDetails) {
        return NextResponse.json({ error: invalidDetails }, { status: 400 });
      }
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
        p_first_name: details.firstName,
        p_last_name: details.lastName,
        p_middle_initial: details.middleInitial,
        p_staff_kind: details.staffKind,
        p_company_name: details.companyName,
        p_ssn: details.ssn,
        p_tin: details.tin,
        p_address_1: details.address1,
        p_address_2: details.address2,
        p_city: details.city,
        p_state: details.state,
        p_zip: details.zip,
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
          p_first_name: details.firstName,
          p_last_name: details.lastName,
          p_middle_initial: details.middleInitial,
          p_staff_kind: details.staffKind,
          p_company_name: details.companyName,
          p_ssn: details.ssn,
          p_tin: details.tin,
          p_address_1: details.address1,
          p_address_2: details.address2,
          p_city: details.city,
          p_state: details.state,
          p_zip: details.zip,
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
          track: {
            sb,
            purpose: "staff_invitation",
            entityType: "profile",
            entityId: link.userId ?? null,
          },
        })
      : await (async () => {
          const { logEmailAttempt } = await import("@/lib/email");
          await logEmailAttempt(sb, {
            purpose: "staff_invitation",
            to: email,
            subject: "You're invited to the NB Courier workspace",
            status: "failed",
            error: link.error ?? "Could not create an invitation link.",
            entityType: "profile",
            entityId: link.userId ?? null,
          });
          return { ok: false, skipped: true as const };
        })();

    await audit(sb, ctx, req, {
      action: "staff.invited",
      entityType: "profile",
      entityId: link.userId ?? null,
      newValues: { email, role, displayName },
    });
    return NextResponse.json({
      ok: true,
      userId: link.userId,
      invited: !!link.url,
      emailSent: emailResult.ok,
      emailError: emailResult.ok
        ? null
        : emailResult.skipped
          ? "Email sending isn't configured (resend key missing)."
          : emailResult.error || "The invitation email could not be sent.",
    });
  });
}
