import { NextResponse } from "next/server";
import { audit, rpcErrorResponse, withCaller } from "@/lib/server-state";
import { notifyOrderEvent } from "@/lib/order-notifications";

const ACTIONS = new Set([
  "pickup", "deliver", "offline_proof", "wrong_address", "camera_failed",
  "assist", "resolve", "approve", "reject",
]);

export async function POST(req: Request) {
  return withCaller(req, async (sb, ctx, body) => {
    const orderId = Number(body.orderId);
    const action = String(body.action ?? "");
    if (!Number.isInteger(orderId) || !ACTIONS.has(action)) {
      return NextResponse.json({ error: "Invalid transition." }, { status: 400 });
    }
    const { error } = await sb.rpc("transition_order", {
      p_order_id: orderId,
      p_action: action,
      p_note: String(body.note ?? ""),
      p_loc: String(body.loc ?? ""),
    });
    if (error) return rpcErrorResponse(error);
    await audit(sb, ctx, req, {
      action: `order.${action}`,
      entityType: "order",
      entityId: orderId,
      reason: String(body.note ?? ""),
    });
    if (action === "pickup") {
      await notifyOrderEvent(sb, ctx, { orderId, event: "order_picked_up" });
    } else if (action === "deliver" || action === "approve") {
      await notifyOrderEvent(sb, ctx, { orderId, event: "order_delivered" });
    }
    return NextResponse.json({ ok: true });
  });
}
