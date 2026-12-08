import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

const CLIENT_ROLES = ["Account Manager", "Account Supervisor", "Operational User"];
const STATUSES = ["active", "suspended"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const userId = String(body.userId ?? "");
    const role = String(body.role ?? "");
    const status = String(body.status ?? "active");
    if (!userId || !CLIENT_ROLES.includes(role) || !STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid organization user update." }, { status: 400 });
    }
    const { error } = await sb.rpc("manage_organization_user", {
      p_user_id: userId,
      p_role: role,
      p_status: status,
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "org.user.updated",
      entityType: "profile",
      entityId: userId,
      newValues: { role, status },
    });
    return NextResponse.json({ ok: true });
  });
}
