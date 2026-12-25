import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { notifyOrderEvent } from "@/lib/order-notifications";

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const orderId = Number(body.orderId);
    const driverSlot = Number(body.driverSlot);
    if (!Number.isInteger(orderId) || !Number.isInteger(driverSlot)) {
      return NextResponse.json({ error: "Invalid assignment." }, { status: 400 });
    }
    const { error } = await sb.rpc("assign_order", { p_order_id: orderId, p_driver_slot: driverSlot });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: "order.assigned",
      entityType: "order",
      entityId: orderId,
      newValues: { driverSlot },
    });
    await notifyOrderEvent(sb, ctx, {
      orderId,
      event: "order_assigned",
      detail: `Assigned to driver slot ${driverSlot}`,
    });
    return NextResponse.json({ ok: true });
  });
}
