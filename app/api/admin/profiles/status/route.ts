import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";

const STATUSES = ["active", "pending", "suspended", "deactivated"];

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const userId = String(body.userId ?? "");
    const status = String(body.status ?? "");
    if (!userId || !STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid account update." }, { status: 400 });
    }
    const { error } = await sb.rpc("set_profile_status", {
      p_user_id: userId,
      p_status: status,
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "user.status.changed",
      entityType: "profile",
      entityId: userId,
      newValues: { status },
    });
    return NextResponse.json({ ok: true });
  });
}
