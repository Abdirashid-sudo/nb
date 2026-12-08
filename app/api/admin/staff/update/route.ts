import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { normalizeStaffDetails, staffDetailsError, type StaffDetails } from "@/lib/account-fields";

const STAFF_ROLES = ["Admin", "Manager", "Dispatcher", "Driver"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    if (ctx.role !== "Admin") {
      return NextResponse.json({ error: "Only an Administrator can edit staff." }, { status: 403 });
    }

    const userId = String(body.userId ?? "");
    const role = String(body.role ?? "");
    const displayName = String(body.displayName ?? "").trim();
    const driverIdxRaw = body.driverIdx;
    const driverIdx =
      driverIdxRaw === undefined || driverIdxRaw === null || driverIdxRaw === ""
        ? null
        : Number(driverIdxRaw);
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

    if (!userId) {
      return NextResponse.json({ error: "A user id is required." }, { status: 400 });
    }
    if (!STAFF_ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid staff role." }, { status: 400 });
    }
    if (driverIdx !== null && (!Number.isInteger(driverIdx) || driverIdx < 0)) {
      return NextResponse.json({ error: "Invalid driver slot." }, { status: 400 });
    }
    const invalidDetails = staffDetailsError(details);
    if (invalidDetails) {
      return NextResponse.json({ error: invalidDetails }, { status: 400 });
    }

    const { error } = await sb.rpc("update_staff_profile", {
      p_user_id: userId,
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
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "staff.updated",
      entityType: "profile",
      entityId: userId,
      newValues: { role, displayName },
    });
    return NextResponse.json({ ok: true });
  });
}
