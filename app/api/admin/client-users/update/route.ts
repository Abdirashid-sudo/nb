import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

const CLIENT_ROLES = ["Account Manager", "Account Supervisor", "Operational User"];
const STATUSES = ["active", "pending", "suspended", "deactivated"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    if (ctx.role !== "Admin") {
      return NextResponse.json({ error: "Only an Administrator can edit organization users." }, { status: 403 });
    }
    const userId = String(body.userId ?? "");
    const role = String(body.role ?? "");
    const status = String(body.status ?? "active");
    const displayName = String(body.displayName ?? "").trim();
    if (!userId || !CLIENT_ROLES.includes(role) || !STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid organization user update." }, { status: 400 });
    }
    const { error } = await sb.rpc("update_client_user", {
      p_user_id: userId,
      p_role: role,
      p_status: status,
      p_display_name: displayName,
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "client.user.updated",
      entityType: "profile",
      entityId: userId,
      newValues: { role, status, displayName },
    });
    return NextResponse.json({ ok: true });
  });
}
