import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

const STAFF_ROLES = ["Admin", "Manager", "Dispatcher", "Driver"];
const CLIENT_ROLES = ["Account Manager", "Account Supervisor", "Operational User"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const userId = String(body.userId ?? "");
    const role = String(body.role ?? "");
    const kind = String(body.kind ?? "");

    if (!userId) {
      return NextResponse.json({ error: "A user id is required." }, { status: 400 });
    }

    if (kind === "staff") {
      if (!STAFF_ROLES.includes(role)) {
        return NextResponse.json({ error: "Invalid staff role." }, { status: 400 });
      }
      const { error } = await sb.rpc("upsert_staff_profile", {
        p_user_id: userId,
        p_role: role,
        p_display_name: String(body.displayName ?? ""),
      });
      if (error) return rpcErrorResponse(error);
      return NextResponse.json({ ok: true });
    }

    if (kind === "client") {
      const organizationId = String(body.organizationId ?? "");
      if (!organizationId || !CLIENT_ROLES.includes(role)) {
        return NextResponse.json({ error: "Invalid client-role assignment." }, { status: 400 });
      }
      const { error } = await sb.rpc("assign_organization_user", {
        p_user_id: userId,
        p_organization_id: organizationId,
        p_role: role,
      });
      if (error) return rpcErrorResponse(error);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown account action." }, { status: 400 });
  });
}
