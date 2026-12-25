import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { notifyOrderEvent } from "@/lib/order-notifications";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const id = Number(body.id ?? body.orderId);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid order." }, { status: 400 });
    }
    const { error } = await sb.rpc("submit_order", { p_order_id: id });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "order.submitted",
      entityType: "order",
      entityId: id,
    });
    await notifyOrderEvent(sb, ctx, { orderId: id, event: "order_submitted" });
    return NextResponse.json({ ok: true });
  });
}
