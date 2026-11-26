import { NextResponse } from "next/server";
import { rpcErrorResponse, withCaller } from "@/lib/server-state";

export async function POST(req: Request) {
  return withCaller(req, async (sb, _ctx, body) => {
    const orderId = Number(body.orderId);
    const driverSlot = Number(body.driverSlot);
    if (!Number.isInteger(orderId) || !Number.isInteger(driverSlot)) {
      return NextResponse.json({ error: "Invalid assignment." }, { status: 400 });
    }
    const { error } = await sb.rpc("assign_order", { p_order_id: orderId, p_driver_slot: driverSlot });
    if (error) return rpcErrorResponse(error);
    return NextResponse.json({ ok: true });
  });
}
